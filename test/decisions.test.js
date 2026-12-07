import { test } from "node:test";
import assert from "node:assert/strict";
import { classifyApiError } from "../server/services/decisionsService.js";

test("API failures map to actionable fallback reasons", () => {
  const e = (props) => Object.assign(new Error(props.message || "x"), props);
  assert.equal(classifyApiError(e({ name: "TimeoutError" })), "api_timeout");
  assert.equal(classifyApiError(e({ status: 403 })), "invalid_api_key");
  assert.equal(classifyApiError(e({ status: 400, message: "API key not valid. Please pass a valid API key." })), "invalid_api_key");
  assert.equal(classifyApiError(e({ status: 400, message: "Decisions API HTTP 400 API_KEY_INVALID" })), "invalid_api_key");
  assert.equal(classifyApiError(e({ status: 404 })), "model_unavailable");
  assert.equal(classifyApiError(e({ status: 429 })), "quota_exceeded");
  assert.equal(classifyApiError(e({ status: 500 })), "api_error");
});
