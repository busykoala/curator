import { format, stripVTControlCharacters } from "node:util";
import { context, propagation, SpanKind, trace } from "@opentelemetry/api";
import type { Context, TextMapGetter, TextMapSetter } from "@opentelemetry/api";
import { AsyncLocalStorageContextManager } from "@opentelemetry/context-async-hooks";
import { suppressTracing, W3CTraceContextPropagator } from "@opentelemetry/core";
import { OTLPTraceExporter } from "@opentelemetry/exporter-trace-otlp-http";
import { UndiciInstrumentation } from "@opentelemetry/instrumentation-undici";
import { detectResources, resourceAttributesEnvDetector, serviceNameEnvDetector } from "@opentelemetry/resources";
import { BatchSpanProcessor, TracerProvider } from "@opentelemetry/sdk-trace";
import type { ReadableSpan } from "@opentelemetry/sdk-trace";

// An allowlist, because instrumentations also record full URLs, user agents and client addresses.
// Routes are patterns such as /playlists/[id], never the requested path.
const KEPT_ATTRIBUTES = new Set([
  "http.method", "http.request.method", "http.status_code", "http.response.status_code", "http.route",
  "next.route", "next.span_type", "next.rsc", "server.address", "server.port", "error.type",
]);

export function isClusterHost(host: unknown): boolean {
  return typeof host === "string" && (/^[^.:]+$/.test(host) || /\.(svc|cluster\.local)$/.test(host));
}

export function scrubText(text: string): string {
  return text
    .replace(/\?[^\s"'<>]+/g, "")
    .replace(/\/\/[^\s/@]+@/g, "//")
    .replace(/[^\s"'<>:;,()=/@]{1,64}@[^\s"'<>:;,()=/@]{1,255}\.[a-z]+/gi, "[email]");
}

export function scrubSpan(span: ReadableSpan): ReadableSpan {
  const clusterCall = isClusterHost(span.attributes["server.address"]);
  const attributes = Object.fromEntries(Object.entries(span.attributes)
    .filter(([key]) => KEPT_ATTRIBUTES.has(key) || (clusterCall && key === "url.path")));
  return Object.create(span, {
    name: { value: scrubText(span.name) },
    attributes: { value: attributes },
    // Exception events and status messages can quote user input; error.type stays.
    events: { value: [] },
    links: { value: [] },
    status: { value: { code: span.status.code } },
  });
}

class ScrubbingExporter extends OTLPTraceExporter {
  export(spans: ReadableSpan[], done: Parameters<OTLPTraceExporter["export"]>[1]) {
    super.export(spans.map(scrubSpan), done);
  }
}

export class ClusterPropagator extends W3CTraceContextPropagator {
  inject(ctx: Context, carrier: unknown, setter: TextMapSetter) {
    const span = trace.getSpan(ctx) as Partial<ReadableSpan> | undefined;
    if (span?.kind === undefined) return;
    // Next.js also injects its own server span to link the proxy and the page render.
    if (span.kind === SpanKind.CLIENT && !isClusterHost(span.attributes?.["server.address"])) return;
    super.inject(ctx, carrier, setter);
  }

  extract(ctx: Context, carrier: unknown, getter: TextMapGetter) {
    if (String(getter.get(carrier, "user-agent")).startsWith("kube-probe/")) return suppressTracing(ctx);
    return super.extract(ctx, carrier, getter);
  }
}

type ErrorLike = { name?: string; message?: string; stack: string; code?: unknown; status?: unknown; digest?: unknown; cause?: unknown };

// Some libraries log errors as plain objects.
function isErrorLike(value: unknown): value is ErrorLike {
  return typeof value === "object" && value !== null && typeof (value as ErrorLike).stack === "string";
}

// The message is left out: it can quote chat texts or links with an API key.
function describeError({ name, code, status, digest, cause, stack }: ErrorLike) {
  return {
    name, code, status, digest,
    cause: isErrorLike(cause) ? cause.code ?? cause.name : undefined,
    stack: stack.split("\n").filter(line => /^\s+at /.test(line)).join("\n"),
  };
}

// The workers log their events as JSON text.
function parseEvent(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}

export function logLine(level: string, args: unknown[]): string {
  const texts: unknown[] = [];
  const fields: Record<string, unknown> = {};
  for (const item of args) {
    const arg = typeof item === "string" && item.startsWith("{") ? parseEvent(item) : item;
    if (isErrorLike(arg)) fields.error = arg;
    else if (typeof arg === "object" && arg !== null) Object.assign(fields, arg);
    else texts.push(arg);
  }
  // Some callers pass the message next to the error.
  const message = isErrorLike(fields.error) ? fields.error.message : undefined;
  if (fields.message === message) delete fields.message;
  const spanContext = trace.getActiveSpan()?.spanContext();
  const entry = {
    ...fields,
    time: new Date().toISOString(),
    level,
    msg: stripVTControlCharacters(format(...texts.filter(text => text !== message))).trim() || undefined,
    trace_id: spanContext?.traceId,
    span_id: spanContext?.spanId,
  };
  try {
    return JSON.stringify(entry, (_key, value) =>
      isErrorLike(value) ? describeError(value) : typeof value === "string" ? scrubText(value) : value);
  } catch {
    return JSON.stringify({ time: entry.time, level, msg: scrubText(entry.msg ?? "") });
  }
}

export function startTelemetry() {
  for (const method of ["debug", "log", "info", "warn", "error"] as const) {
    console[method] = (...args: unknown[]) => {
      process.stdout.write(`${logLine(method === "log" ? "info" : method, args)}\n`);
    };
  }

  // The undici instrumentation records fetch calls already.
  process.env.NEXT_OTEL_FETCH_DISABLED = "1";
  context.setGlobalContextManager(new AsyncLocalStorageContextManager().enable());
  propagation.setGlobalPropagator(new ClusterPropagator());
  trace.setGlobalTracerProvider(new TracerProvider({
    resource: detectResources({ detectors: [resourceAttributesEnvDetector, serviceNameEnvDetector] }),
    spanProcessors: [new BatchSpanProcessor({ exporter: new ScrubbingExporter() })],
  }));
  new UndiciInstrumentation();
}
