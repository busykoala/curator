import test from "node:test";
import assert from "node:assert/strict";
import { defaultTextMapSetter, ROOT_CONTEXT, SpanKind, trace } from "@opentelemetry/api";
import { InMemorySpanExporter, SimpleSpanProcessor, TracerProvider } from "@opentelemetry/sdk-trace";
import { ClusterPropagator, logLine, scrubSpan } from "./telemetry";

const exporter = new InMemorySpanExporter();
const tracer = new TracerProvider({ spanProcessors: [new SimpleSpanProcessor({ exporter })] }).getTracer("test");

function clientSpan(host: string) {
  return tracer.startSpan("GET", { kind: SpanKind.CLIENT, attributes: {
    "server.address": host, "url.full": `http://${host}/rest/ping.view?u=anna&t=secret&s=secret`, "url.path": "/rest/ping.view", "url.query": "u=anna&t=secret&s=secret",
  } });
}

test("an exported span keeps the path of a cluster call but no query string or error message", () => {
  const span = clientSpan("navidrome");
  span.recordException(new Error("secret"));
  span.setStatus({ code: 2, message: "secret" });
  span.end();
  const { attributes, events, status } = scrubSpan(exporter.getFinishedSpans()[0]);
  assert.deepEqual({ attributes, events, status }, {
    attributes: { "server.address": "navidrome", "url.path": "/rest/ping.view" }, events: [], status: { code: 2 },
  });
});

test("traceparent goes to cluster hosts only", () => {
  for (const [host, sent] of [["navidrome", true], ["inference-api.inference.svc.cluster.local", true], ["api.deezer.com", false], ["10.0.0.1", false]] as const) {
    const carrier: Record<string, string> = {};
    new ClusterPropagator().inject(trace.setSpan(ROOT_CONTEXT, clientSpan(host)), carrier, defaultTextMapSetter);
    assert.equal("traceparent" in carrier, sent, host);
  }
});

test("a worker event stays one JSON object and loses its query strings", () => {
  const line = logLine("warn", [JSON.stringify({ event: "acquisition_monitor_error", error: "Error: http://prowlarr:9696/1/download?apikey=secret&link=secret failed" })]);
  assert.doesNotMatch(line, /secret/);
  const entry = JSON.parse(line);
  assert.equal(entry.event, "acquisition_monitor_error");
  assert.equal(entry.level, "warn");
  assert.equal(entry.error, "Error: http://prowlarr:9696/1/download failed");
});
