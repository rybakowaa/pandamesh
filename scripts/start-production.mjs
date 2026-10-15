import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { setTimeout as delay } from "node:timers/promises";

const root = fileURLToPath(new URL("../", import.meta.url));
const require = createRequire(new URL("../apps/web/package.json", import.meta.url));
const children = [];
let stopping = false;

function stop(code) {
  if (stopping) return;
  stopping = true;
  process.exitCode = code;
  for (const child of children) child.kill("SIGTERM");
  setTimeout(() => {
    for (const child of children) child.kill("SIGKILL");
  }, 8000).unref();
}

function start(args, cwd, env) {
  const child = spawn(process.execPath, args, { cwd, env, stdio: "inherit" });
  children.push(child);
  child.once("error", (error) => { console.error(error); stop(1); });
  child.once("exit", (code) => {
    if (!stopping) {
      console.error(`Service exited unexpectedly (${code ?? "signal"})`);
      stop(1);
    }
  });
  return child;
}

process.on("SIGTERM", () => stop(0));
process.on("SIGINT", () => stop(0));

start(["dist/server.js"], `${root}apps/api`, { ...process.env, PORT: "4000" });
let ready = false;
for (let attempt = 0; attempt < 120 && !stopping; attempt++) {
  try {
    const response = await fetch("http://127.0.0.1:4000/health", { signal: AbortSignal.timeout(1000) });
    await response.arrayBuffer();
    if (response.ok) { ready = true; break; }
  } catch { /* Wait for database initialization. */ }
  await delay(500);
}
if (!stopping && ready) {
  start([require.resolve("next/dist/bin/next"), "start", "--hostname", "0.0.0.0", "--port", process.env.PORT ?? "8080"], `${root}apps/web`, process.env);
} else if (!stopping) {
  console.error("API did not become ready within 60 seconds");
  stop(1);
}
