// Builds the app twice in temp folders ("two deployments") with test-only
// settings. .env.local is never copied, so tests can't reach the real project.
import { execFile } from "node:child_process";
import { cp, mkdtemp, rm, symlink } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { APP_ENV, APP_PORT, STUB_PORT } from "./config";
import { startApp } from "./server";
// @ts-expect-error -- plain JavaScript test helper
import { createFakeAuth, createGateway } from "./supabase-stub.mjs";

const FILES = ["src", "public", "package.json", "next.config.ts", "postcss.config.mjs", "tsconfig.json"];

async function build(dir: string) {
  for (const file of FILES) await cp(file, join(dir, file), { recursive: true });
  await symlink(join(process.cwd(), "node_modules"), join(dir, "node_modules"));
  await promisify(execFile)(process.execPath, ["node_modules/next/dist/bin/next", "build", "--no-lint"], {
    cwd: dir,
    env: { ...process.env, ...APP_ENV },
  }).catch((e) => {
    throw new Error(`Build failed:\n${e.stdout}\n${e.stderr}`);
  });
}

export default async function setup() {
  const root = await mkdtemp(join(tmpdir(), "lock-in-e2e-"));
  const [a, b] = [join(root, "a"), join(root, "b")];
  await Promise.all([build(a), build(b)]);
  Object.assign(process.env, { E2E_BUILD_A: a, E2E_BUILD_B: b });

  // E2E_EXTERNAL_STUB: something else already serves the stub's port.
  const stub = process.env.E2E_EXTERNAL_STUB
    ? null
    : createGateway(createFakeAuth({ siteUrl: APP_ENV.NEXT_PUBLIC_SITE_URL })).listen(STUB_PORT, "127.0.0.1");
  const stopApp = await startApp(a, APP_PORT);
  return async () => {
    await stopApp();
    stub?.closeAllConnections();
    stub?.close();
    await rm(root, { recursive: true, force: true });
  };
}
