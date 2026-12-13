import assert from "node:assert/strict";
import test from "node:test";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { glitchtipEnabled, sanitizeErrorEvent, routeGroup } from "./glitchtip";

test("GlitchTip is restricted to the production project host", () => {
  const dsn = "https://abc@app.glitchtip.com/123";
  assert.equal(glitchtipEnabled(dsn, "production"), true);
  assert.equal(glitchtipEnabled(dsn, "preview"), false);
  assert.equal(
    glitchtipEnabled("https://abc@evil.example/123", "production"),
    false,
  );
  assert.equal(glitchtipEnabled(undefined, "production"), false);
});

test("only an allowlisted, privacy-minimized error is forwarded", () => {
  const event = sanitizeErrorEvent(
    {
      event_id: "test",
      type: undefined,
      message: "secret message",
      user: { email: "secret@example.com" },
      request: {
        url: "https://example.com/secret",
        headers: { Authorization: "secret" },
        data: "secret",
      },
      breadcrumbs: [{ message: "secret" }],
      extra: { password: "secret" },
      exception: {
        values: [
          {
            type: "TypeError",
            value: "secret",
            stacktrace: {
              frames: [
                {
                  filename:
                    "https://www.malihubke.online/_next/static/chunks/foo.js?secret",
                  lineno: 7,
                  vars: { password: "secret" },
                },
                { filename: "https://www.malihubke.online/orders/secret" },
              ],
            },
          },
        ],
      },
    },
    "nextjs-browser",
  );
  assert.equal(event?.tags?.service, "nextjs-browser");
  assert.equal(
    event?.exception?.values?.[0]?.stacktrace?.frames?.[0]?.filename,
    "_next/static/chunks/foo.js",
  );
  assert.equal(event?.exception?.values?.[0]?.stacktrace?.frames?.length, 1);
  assert.doesNotMatch(JSON.stringify(event), /secret|password|Authorization/);
  assert.equal(
    sanitizeErrorEvent({ type: undefined, message: "secret" }, "nextjs-server"),
    null,
  );
});

test("a Vercel build never generates an SDK tunnel route", () => {
  const project = mkdtempSync(join(tmpdir(), "malihub-monitoring-"));
  try {
    mkdirSync(join(project, "src/app"), { recursive: true });
    const configPath = resolve("next.config.ts");
    const script = `process.chdir(${JSON.stringify(project)}); require(${JSON.stringify(configPath)});`;
    const result = spawnSync(
      process.execPath,
      ["--import", "tsx", "-e", script, "build"],
      {
        env: { ...process.env, VERCEL: "1", VERCEL_ENV: "preview" },
        encoding: "utf8",
      },
    );
    assert.equal(result.status, 0, result.stderr);
    assert.equal(existsSync(join(project, "src/app/sentry-tunnel")), false);
  } finally {
    rmSync(project, { recursive: true, force: true });
  }
});

test("route groups never expose private path segments", () => {
  assert.equal(routeGroup("/messages/assistant"), "malibot");
  assert.equal(routeGroup("/admin/support"), "admin-support");
  assert.equal(routeGroup("/messages/private-id"), "messages");
  assert.equal(routeGroup("/private@example.com"), "other");
});
test("hydration classification does not expose exception arguments", () => {
  const result = sanitizeErrorEvent({ type: undefined, exception: { values: [{ type: "Error", value: "Minified React error #418; secret customer data" }] } }, "nextjs-browser");
  assert.equal(result?.exception?.values?.[0]?.value, "React hydration mismatch (#418)");
  assert.doesNotMatch(JSON.stringify(result), /secret customer data/);
});
