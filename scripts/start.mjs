import { spawn } from "node:child_process";

const children = new Set();
let stopping = false;
function telemetryEnv(name) {
  if (!process.env.OTEL_EXPORTER_OTLP_ENDPOINT) return {};
  const preload = `--import=${new URL("../.workers/otel.mjs", import.meta.url).href}`;
  return { OTEL_SERVICE_NAME: `curator-${name}`, NODE_OPTIONS: `${process.env.NODE_OPTIONS ?? ""} ${preload}`.trim() };
}
function launch(name, command, args, restart = false, env = process.env) {
  const child = spawn(command, args, { stdio: "inherit", env: { ...env, ...telemetryEnv(name) } });
  children.add(child);
  child.on("exit", (code, signal) => {
    children.delete(child);
    if (stopping) return;
    if (restart) {
      console.error(JSON.stringify({ event: "child_restart", component: name, exit: code ?? signal, at: new Date().toISOString() }));
      setTimeout(() => launch(name, command, args, true, env), 2_000);
      return;
    }
    stop(code ?? 1);
  });
}
function stop(code = 0) {
  if (stopping) return;
  stopping = true;
  for (const child of children) child.kill("SIGTERM");
  setTimeout(() => process.exit(code), 8_000).unref();
}
process.on("SIGTERM", () => stop(0));
process.on("SIGINT", () => stop(0));
launch("web", "node", ["server.js"], false, { ...process.env, HOSTNAME: "0.0.0.0", PORT: process.env.PORT ?? "3000" });
launch("worker", "node", [".workers/worker.mjs"], true);
launch("acquisition", "node", [".workers/acquisition-worker.mjs"], true);

launch("playlist-chat", "node", [".workers/playlist-chat-worker.mjs"], true);
launch("playlist-refresh", "node", [".workers/playlist-refresh-worker.mjs"], true);
