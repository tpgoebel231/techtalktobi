import assert from "node:assert/strict";
import { beforeEach, describe, it } from "node:test";
import { handleDoodleRequest, resetDoodleRateLimit } from "./http.server.ts";
import { createMemoryDoodleStore, type DoodleStore } from "./store.server.ts";
import { zonedMinutesToUtc } from "./time.ts";

function berlinMorning(): string {
  return zonedMinutesToUtc("2027-01-14", 9 * 60, "Europe/Berlin").toISOString();
}

function createBody() {
  return {
    title: "Thursday sync",
    hostTimezone: "Europe/Berlin",
    slotMinutes: 60,
    options: [{ startUtc: berlinMorning() }],
  };
}

function request(
  method: string,
  url: string,
  body?: unknown,
  headers: Record<string, string> = {},
): Request {
  return new Request(url, {
    method,
    headers: {
      "content-type": "application/json",
      "x-forwarded-for": "203.0.113.10",
      ...headers,
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

describe("doodle API on the memory store", () => {
  let store: DoodleStore;

  beforeEach(() => {
    store = createMemoryDoodleStore();
    resetDoodleRateLimit();
  });

  it("creates, votes, edits, and deletes a poll", async () => {
    const created = await handleDoodleRequest(
      request("POST", "http://localhost/api/doodle", createBody()),
      store,
    );
    assert.equal(created.status, 201);
    const body = (await created.json()) as { id: string; adminToken: string };

    const vote = await handleDoodleRequest(
      request("POST", `http://localhost/api/doodle?id=${body.id}`, {
        name: "Ada",
        votes: [{ optionId: berlinMorning(), choice: "yes" }],
      }),
      store,
    );
    assert.equal(vote.status, 200);

    const denied = await handleDoodleRequest(
      request("PUT", `http://localhost/api/doodle?id=${body.id}`, {
        ...createBody(),
        title: "Nope",
      }),
      store,
    );
    assert.equal(denied.status, 403);

    const updated = await handleDoodleRequest(
      request(
        "PUT",
        `http://localhost/api/doodle?id=${body.id}`,
        { ...createBody(), title: "Friday sync" },
        { authorization: `Bearer ${body.adminToken}` },
      ),
      store,
    );
    assert.equal(updated.status, 200);

    const removed = await handleDoodleRequest(
      request("DELETE", `http://localhost/api/doodle?id=${body.id}`, undefined, {
        authorization: `Bearer ${body.adminToken}`,
      }),
      store,
    );
    assert.equal(removed.status, 200);
  });

  it("allows a published-host write when Sec-Fetch-Site is same-origin", async () => {
    const response = await handleDoodleRequest(
      request("POST", "http://localhost/api/doodle", createBody(), {
        origin: "https://techtalktobi-doodle.grok.me",
        "sec-fetch-site": "same-origin",
        host: "internal.provider.example",
      }),
      store,
    );
    assert.equal(response.status, 201);
  });

  it("rejects a foreign origin", async () => {
    const response = await handleDoodleRequest(
      request("POST", "http://localhost/api/doodle", createBody(), {
        origin: "https://evil.example",
      }),
      store,
    );
    assert.equal(response.status, 403);
  });
});
