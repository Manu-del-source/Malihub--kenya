import assert from "node:assert/strict";
import test from "node:test";
import { glitchtipEnabled, sanitizeErrorEvent } from "./glitchtip";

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
