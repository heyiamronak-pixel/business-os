import { test } from "node:test";
import assert from "node:assert/strict";
import { authErrorMessage, retryDelaySeconds, newPasswordError, AuthRequestError } from "../../artifacts/business-os/src/lib/auth-errors";
test("email quota is distinguished from credentials and request throttling", () => {
  assert.match(authErrorMessage("over_email_send_rate_limit",429), /hourly email limit/);
  assert.match(authErrorMessage("email_not_confirmed",400), /Verify your email/);
  assert.equal(retryDelaySeconds("over_email_send_rate_limit",429,null),3600);
  assert.equal(retryDelaySeconds("over_request_rate_limit",429,"90"),90);
  assert.equal(retryDelaySeconds(undefined,400,null),0);
  assert.equal(new AuthRequestError("over_email_send_rate_limit",429,3600).retryAfterSeconds,3600);
});
test("new passwords reject short and trivial values",()=>{
  assert.ok(newPasswordError("123456789012"));
  assert.ok(newPasswordError("aaaaaaaaaaaa"));
  assert.ok(newPasswordError("short"));
  assert.equal(newPasswordError("A-long-example-phrase"),null);
});
