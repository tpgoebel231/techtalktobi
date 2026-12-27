import assert from "node:assert/strict";
import { beforeEach, describe, it } from "node:test";
import { CRITERIA, CRITERION_IDS } from "./catalog.ts";
import { handleTadRequest, resetTadRateLimit } from "./http.server.ts";
import { createMemoryTadStore, type TadStore } from "./store.server.ts";

function ratings(score: number | null = 8, comment = "") {
  return Object.fromEntries(
    CRITERION_IDS.map((id, index) => [
      id,
      { score: score == null ? null : index === CRITERION_IDS.length - 1 ? Math.min(10, score + 1) : score, comment },
    ]),
  );
}

function voteBody(overrides: Record<string, unknown> = {}) {
  return {
    deviceId: "device_aaaaaaaaaaaa",
    versionId: "tad-14.3.13",
    country: "DE",
    region: "Bayern",
    road: "autobahn",
    unsupervised: "nein",
    ratings: ratings(),
    ...overrides,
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
      origin: "https://techtalktobi.com",
      ...headers,
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

describe("TAD API", () => {
  let store: TadStore;

  beforeEach(() => {
    store = createMemoryTadStore();
    resetTadRateLimit();
  });

  it("exposes versions and criteria without software build or author scores", async () => {
    const response = await handleTadRequest(request("GET", "http://localhost/api/tad?op=config"), store);
    assert.equal(response.status, 200);
    assert.equal(response.headers.get("access-control-allow-origin"), "https://techtalktobi.com");
    const body = (await response.json()) as {
      versions: { id: string; labels: { DE: string; CH: string } }[];
      criteria: { text: string }[];
    };
    assert.deepEqual(body.versions, [
      { id: "tad-14.3.13", labels: { DE: "TAD 14.3.13", CH: "TAD 14.3.13" } },
    ]);
    assert.equal(body.criteria.length, 37);
    const dumped = JSON.stringify(body);
    assert.equal(dumped.includes("2026.45.100"), false);
    assert.equal(dumped.includes("Angehaltener Schulbus"), false);
    assert.equal(dumped.includes("scores"), false);
    assert.equal(
      body.criteria.some((item) => item.text.endsWith(" ")),
      false,
    );
    assert.equal(CRITERIA.length, 37);
  });

  it("returns notify diagnostics without the secret", async () => {
    const previousUrl = process.env.TAD_NOTIFY_URL;
    const previousSecret = process.env.TAD_NOTIFY_SECRET;
    const previousKey = process.env.TAD_NOTIFY_KEY;
    process.env.TAD_NOTIFY_URL = "https://hooks.example.test/path";
    process.env.TAD_NOTIFY_SECRET = "diagnostic-secret";
    delete process.env.TAD_NOTIFY_KEY;
    try {
      const response = await handleTadRequest(request("GET", "http://localhost/api/tad?op=notifycheck"), store);
      assert.equal(response.status, 200);
      const body = (await response.json()) as {
        urlSet: boolean;
        secretSet: boolean;
        keySet: boolean;
        urlHost: string;
        secretSha256First12: string;
        keySha256First12: string;
        signingWith: string;
      };
      assert.equal(body.urlSet, true);
      assert.equal(body.secretSet, true);
      assert.equal(body.keySet, false);
      assert.equal(body.urlHost, "hooks.example.test");
      assert.equal(body.secretSha256First12.length, 12);
      assert.equal(body.keySha256First12, "");
      assert.equal(body.signingWith, "TAD_NOTIFY_SECRET");
      assert.equal(JSON.stringify(body).includes("diagnostic-secret"), false);
      assert.equal(JSON.stringify(body).includes("/path"), false);
    } finally {
      if (previousUrl === undefined) delete process.env.TAD_NOTIFY_URL;
      else process.env.TAD_NOTIFY_URL = previousUrl;
      if (previousSecret === undefined) delete process.env.TAD_NOTIFY_SECRET;
      else process.env.TAD_NOTIFY_SECRET = previousSecret;
      if (previousKey === undefined) delete process.env.TAD_NOTIFY_KEY;
      else process.env.TAD_NOTIFY_KEY = previousKey;
    }
  });

  it("exports the notify secret only as ciphertext", async () => {
    const previousSecret = process.env.TAD_NOTIFY_SECRET;
    process.env.TAD_NOTIFY_SECRET = "diagnostic-secret";
    try {
      const response = await handleTadRequest(request("GET", "http://localhost/api/tad?op=keyexport"), store);
      assert.equal(response.status, 200);
      const body = (await response.json()) as { alg: string; ciphertext: string };
      assert.equal(body.alg, "RSA-OAEP-256");
      assert.ok(body.ciphertext.length > 20);
      assert.equal(JSON.stringify(body).includes("diagnostic-secret"), false);
    } finally {
      if (previousSecret === undefined) delete process.env.TAD_NOTIFY_SECRET;
      else process.env.TAD_NOTIFY_SECRET = previousSecret;
    }
  });

  it("rejects a foreign origin", async () => {
    const response = await handleTadRequest(
      request("GET", "http://localhost/api/tad?op=config", undefined, { origin: "https://evil.example" }),
      store,
    );
    assert.equal(response.status, 403);
  });

  it("stores one vote per device and version, then updates it", async () => {
    const first = await handleTadRequest(request("POST", "http://localhost/api/tad", voteBody()), store);
    assert.equal(first.status, 201);
    const second = await handleTadRequest(
      request("POST", "http://localhost/api/tad", voteBody({ unsupervised: "ja", ratings: ratings(9) })),
      store,
    );
    assert.equal(second.status, 200);
    const payload = (await second.json()) as { updated: boolean };
    assert.equal(payload.updated, true);
  });

  it("hides averages below three votes and shows them afterwards", async () => {
    for (const [i, device] of ["device_aaaaaaaaaaaa", "device_bbbbbbbbbbbb"].entries()) {
      const response = await handleTadRequest(
        request("POST", "http://localhost/api/tad", voteBody({ deviceId: device, ratings: ratings(6 + i) }), {
          "x-forwarded-for": `203.0.113.${20 + i}`,
        }),
        store,
      );
      assert.equal(response.status, 201);
    }
    const hidden = await handleTadRequest(
      request("GET", "http://localhost/api/tad?op=results&version=tad-14.3.13"),
      store,
    );
    const hiddenBody = (await hidden.json()) as {
      criteria: { id: string; average: number | null; count: number }[];
      unsupervised: { hidden: boolean };
    };
    assert.equal(hiddenBody.criteria[0]?.average, null);
    assert.equal(hiddenBody.unsupervised.hidden, true);

    await handleTadRequest(
      request("POST", "http://localhost/api/tad", voteBody({ deviceId: "device_cccccccccccc", ratings: ratings(9) }), {
        "x-forwarded-for": "203.0.113.30",
      }),
      store,
    );
    const shown = await handleTadRequest(
      request("GET", "http://localhost/api/tad?op=results&version=tad-14.3.13"),
      store,
    );
    const shownBody = (await shown.json()) as {
      criteria: { average: number | null; count: number }[];
      unsupervised: { hidden: boolean; jaPercent: number | null };
    };
    assert.equal(shownBody.criteria[0]?.count, 3);
    assert.equal(shownBody.criteria[0]?.average, 7.3);
    assert.equal(shownBody.unsupervised.hidden, false);
    assert.equal(shownBody.unsupervised.jaPercent, 0);
  });

  it("returns newest comments as plain text and paginates", async () => {
    for (let i = 0; i < 12; i++) {
      await handleTadRequest(
        request(
          "POST",
          "http://localhost/api/tad",
          voteBody({
            deviceId: `device_${String(i).padStart(12, "0")}`,
            ratings: ratings(7, `<b>Kommentar ${i}</b>`),
          }),
          { "x-forwarded-for": `198.51.100.${i + 1}` },
        ),
        store,
      );
    }
    const page = await handleTadRequest(
      request("GET", "http://localhost/api/tad?op=comments&version=tad-14.3.13&criterion=c5"),
      store,
    );
    const body = (await page.json()) as { items: { comment: string }[]; nextOffset: number | null };
    assert.equal(body.items.length, 10);
    assert.equal(body.nextOffset, 10);
    assert.equal(body.items[0]?.comment.includes("<b>"), true);
  });

  it("rate limits votes per IP", async () => {
    for (let i = 0; i < 6; i++) {
      const response = await handleTadRequest(
        request("POST", "http://localhost/api/tad", voteBody({ deviceId: `device_${String(i).padStart(12, "x")}` })),
        store,
      );
      assert.equal(response.status, 201);
    }
    const blocked = await handleTadRequest(
      request("POST", "http://localhost/api/tad", voteBody({ deviceId: "device_zzzzzzzzzzzz" })),
      store,
    );
    assert.equal(blocked.status, 429);
  });

  it("rejects oversized comments and unknown regions", async () => {
    const long = await handleTadRequest(
      request("POST", "http://localhost/api/tad", voteBody({ ratings: ratings(5, "x".repeat(501)) })),
      store,
    );
    assert.equal(long.status, 400);
    const region = await handleTadRequest(
      request("POST", "http://localhost/api/tad", voteBody({ region: "Kalifornien" })),
      store,
    );
    assert.equal(region.status, 400);
  });

  it("accepts a vote without the removed self-drive checkbox", async () => {
    const response = await handleTadRequest(
      request("POST", "http://localhost/api/tad", voteBody()),
      store,
    );
    assert.equal(response.status, 201);
  });

  it("rejects the removed report operation", async () => {
    const response = await handleTadRequest(
      request("POST", "http://localhost/api/tad?op=report", {
        deviceId: "reporter_aaaaaaaa",
        commentId: "missing:c5",
      }),
      store,
    );
    assert.equal(response.status, 400);
  });

  it("ignores a caller-supplied forwarded address when the host set the client address", async () => {
    const { clientIp } = await import("./client-ip.ts");
    const requestWithSpoof = new Request("http://localhost/api/tad", {
      headers: {
        "x-forwarded-for": "198.51.100.9, 203.0.113.77",
        "x-vercel-forwarded-for": "203.0.113.77",
      },
    });
    assert.equal(clientIp(requestWithSpoof), "203.0.113.77");
  });
});
