import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { clientIp } from "./client-ip.ts";

describe("clientIp", () => {
  it("uses the right-most X-Forwarded-For hop", () => {
    const request = new Request("http://localhost/api/login", {
      headers: { "x-forwarded-for": "198.51.100.9, 203.0.113.77" },
    });
    assert.equal(clientIp(request), "203.0.113.77");
  });

  it("ignores a caller-supplied left-most address", () => {
    const request = new Request("http://localhost/api/login", {
      headers: {
        "x-forwarded-for": "1.2.3.4, 203.0.113.10",
        "x-real-ip": "9.9.9.9",
      },
    });
    assert.equal(clientIp(request), "203.0.113.10");
  });

  it("returns unknown when the proxy hop is missing", () => {
    assert.equal(clientIp(new Request("http://localhost/api/login")), "unknown");
  });
});
