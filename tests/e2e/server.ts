import { spawn } from "node:child_process";
import { APP_ENV } from "./config";

/** Serve a build on a port. Returns a function that stops it abruptly. */
export async function startApp(dir: string, port: number): Promise<() => Promise<void>> {
  const app = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "-p", String(port)], {
    cwd: dir,
    env: { ...process.env, ...APP_ENV },
    stdio: "ignore",
  });
  const gone = new Promise((resolve) => app.once("exit", resolve));
  const stop = async () => {
    app.kill("SIGKILL");
    await gone;
  };
  for (let i = 0; i < 150; i++) {
    const ok = await fetch(`http://localhost:${port}/version.json`).then((r) => r.ok, () => false);
    if (ok && app.exitCode === null) return stop;
    if (app.exitCode !== null) break;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  await stop();
  throw new Error(`App did not start on port ${port}. Is the port in use?`);
}
