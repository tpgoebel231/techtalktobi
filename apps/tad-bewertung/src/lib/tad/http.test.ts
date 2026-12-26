import assert from "node:assert/strict";
import { beforeEach, describe, it } from "node:test";
import { CRITERIA, DEFAULT_VERSION } from "./catalog.ts";
import { handleTadRequest, resetTadRateLimit } from "./http.server.ts";
import { createMemoryTadStore, type TadStore } from "./store.server.ts";
import { parseVoteBody, sanitizeComment } from "./validate.ts";

const DEVICE = "11111111-1111-4111-8111-111111111111";
const DEVICE_B = "22222222-2222-4222-8222-222222222222";
const DEVICE_C = "33333333-3333-4333-8333-333333333333";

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
      origin: "https://techtalktobi.com",
      ...headers,
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

function voteBody(deviceId: string, score = 8) {
  return {
    deviceId,
    versionId: DEFAULT_VERSION.id,
    country: "DE",
    region: "Nordrhein-Westfalen",
    roadType: "stadt",
    unsupervised: "nein",
    ratings: CRITERIA.map((item, index) => ({
      criterionId: item.id,
      score: index === 0 ? score : 7,
      skipped: false,
      comment: index === 0 ? "Ruhig auf der Landstraße." : "",
    })),
  };
}

describe("TAD rating API", () => {
  let store: TadStore;

  beforeEach(() => {
    store = createMemoryTadStore();
    resetTadRateLimit();
  });

  it("lists the first software version and German criteria", async () => {
    const response = await handleTadRequest(request("GET", "http://localhost/api/tad?op=config"), store);
    assert.equal(response.status, 200);
    assert.equal(response.headers.get("access-control-allow-origin"), "https://techtalktobi.com");
    const body = (await response.json()) as { versions: { label: string }[]; criteria: { id: string }[] };
    assert.equal(body.versions[0]?.label, "2026.45.100 (FSD 14.3.13)");
    assert.equal(body.criteria.length, 37);
    assert.ok(!body.criteria.some((item) => item.id === "school-bus"));
  });

  it("accepts a vote, updates the same device, and hides averages under three votes", async () => {
    const first = await handleTadRequest(
      request("POST", "http://localhost/api/tad?op=vote", voteBody(DEVICE, 8)),
      store,
    );
    assert.equal(first.status, 201);

    const again = await handleTadRequest(
      request("POST", "http://localhost/api/tad?op=vote", voteBody(DEVICE, 9)),
      store,
    );
    assert.equal(again.status, 200);
    const againBody = (await again.json()) as { updated: boolean };
    assert.equal(againBody.updated, true);

    let results = await handleTadRequest(
      request("GET", `http://localhost/api/tad?op=results&version=${DEFAULT_VERSION.id}`),
      store,
    );
    let payload = (await results.json()) as {
      n: number;
      criteria: { id: string; average: number | null; count: number }[];
    };
    assert.equal(payload.n, 1);
    assert.equal(payload.criteria[0]?.average, null);

    await handleTadRequest(request("POST", "http://localhost/api/tad?op=vote", voteBody(DEVICE_B, 6)), store);
    await handleTadRequest(request("POST", "http://localhost/api/tad?op=vote", voteBody(DEVICE_C, 9)), store);
    results = await handleTadRequest(
      request("GET", `http://localhost/api/tad?op=results&version=${DEFAULT_VERSION.id}`),
      store,
    );
    payload = (await results.json()) as typeof payload;
    assert.equal(payload.n, 3);
    assert.equal(payload.criteria[0]?.count, 3);
    assert.equal(payload.criteria[0]?.average, 8);
  });

  it("rejects HTML comments, unknown regions, and foreign origins on CORS", async () => {
    assert.equal(sanitizeComment("<b>nope</b>").ok, false);
    const bad = parseVoteBody({
      ...voteBody(DEVICE),
      country: "DE",
      region: "Zürich",
    });
    assert.equal(bad.ok, false);

    const blocked = await handleTadRequest(
      request("GET", "http://localhost/api/tad?op=config", undefined, {
        origin: "https://evil.example",
      }),
      store,
    );
    assert.equal(blocked.headers.get("access-control-allow-origin"), null);
  });

  it("filters results by country and road type", async () => {
    await handleTadRequest(request("POST", "http://localhost/api/tad?op=vote", voteBody(DEVICE)), store);
    await handleTadRequest(
      request("POST", "http://localhost/api/tad?op=vote", {
        ...voteBody(DEVICE_B),
        country: "CH",
        region: "Zürich",
        roadType: "autobahn",
      }),
      store,
    );
    const ch = await handleTadRequest(
      request(
        "GET",
        `http://localhost/api/tad?op=results&version=${DEFAULT_VERSION.id}&country=CH&region=Zürich&road=autobahn`,
      ),
      store,
    );
    const payload = (await ch.json()) as { n: number };
    assert.equal(payload.n, 1);
  });
});
