import { test } from "node:test";
import assert from "node:assert/strict";
import { validPushEndpoint } from "./push-endpoint";

test("only HTTPS endpoints of approved browser push services are accepted", () => {
  assert.equal(validPushEndpoint("https://fcm.googleapis.com/fcm/send/abc"), true);
  assert.equal(validPushEndpoint("https://updates.push.services.mozilla.com/wpush/v2/abc"), true);
  for (const url of ["https://127.0.0.1/", "http://fcm.googleapis.com/", "https://fcm.googleapis.com.evil.test/", "https://fcm.googleapis.com:8443/", "https://user@fcm.googleapis.com/"]) {
    assert.equal(validPushEndpoint(url), false);
  }
});
