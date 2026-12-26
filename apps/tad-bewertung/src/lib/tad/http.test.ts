import assert from "node:assert/strict";
import { beforeEach, describe, it } from "node:test";
import { CRITERIA, CRITERION_IDS } from "./catalog.ts";
import { handleTadRequest, resetTadRateLimit } from "./http.server.ts";
import { createMemoryTadStore, type TadStore } from "./store.server.ts";

function ratings(score: number | null = 8, comment = "") {
  return Object.fromEntries(CRITERION_IDS.map((id) => [id, { score, comment }]));
}

function voteBody(overrides: Record<string, unknown> = {}) {
  return {
    deviceId: "device_aaaaaaaaaaaa",
    versionId: "tad-14.3.13",
    country: "DE",
    region: "Bayern",
    road: "autobahn",
    unsupervised: "nein",
    drivesSelf: true,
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

  it("rejects a vote without the self-drive confirmation", async () => {
    const response = await handleTadRequest(
      request("POST", "http://localhost/api/tad", voteBody({ drivesSelf: false })),
      store,
    );
    assert.equal(response.status, 400);
  });

  it("keeps a reported comment visible until three devices report it", async () => {
    await handleTadRequest(
      request("POST", "http://localhost/api/tad", voteBody({ ratings: ratings(8, "Bitte prüfen.") })),
      store,
    );
    const page = await handleTadRequest(
      request("GET", "http://localhost/api/tad?op=comments&version=tad-14.3.13&criterion=c5"),
      store,
    );
    const listed = (await page.json()) as { items: { id: string }[] };
    const commentId = listed.items[0]!.id;
    for (const [i, device] of ["reporter_aaaaaaaa", "reporter_bbbbbbbb"].entries()) {
      const reported = await handleTadRequest(
        request(
          "POST",
          "http://localhost/api/tad?op=report",
          { deviceId: device, commentId },
          { "x-forwarded-for": `203.0.113.${50 + i}` },
        ),
        store,
      );
      assert.equal(reported.status, 200);
    }
    const still = await handleTadRequest(
      request("GET", "http://localhost/api/tad?op=comments&version=tad-14.3.13&criterion=c5"),
      store,
    );
    assert.equal(((await still.json()) as { items: unknown[] }).items.length, 1);
    const third = await handleTadRequest(
      request(
        "POST",
        "http://localhost/api/tad?op=report",
        { deviceId: "reporter_cccccccc", commentId },
        { "x-forwarded-for": "203.0.113.60" },
      ),
      store,
    );
    assert.equal(third.status, 200);
    const hidden = await handleTadRequest(
      request("GET", "http://localhost/api/tad?op=comments&version=tad-14.3.13&criterion=c5"),
      store,
    );
    assert.equal(((await hidden.json()) as { items: unknown[] }).items.length, 0);
  });

  it("does not auto-hide a comment from three device ids on one network", async () => {
    await handleTadRequest(
      request("POST", "http://localhost/api/tad", voteBody({ ratings: ratings(8, "Ein Kommentar.") })),
      store,
    );
    const page = await handleTadRequest(
      request("GET", "http://localhost/api/tad?op=comments&version=tad-14.3.13&criterion=c5"),
      store,
    );
    const commentId = ((await page.json()) as { items: { id: string }[] }).items[0]!.id;
    for (const device of ["reporter_dddddddd", "reporter_eeeeeeee", "reporter_ffffffff"]) {
      const reported = await handleTadRequest(
        request("POST", "http://localhost/api/tad?op=report", { deviceId: device, commentId }),
        store,
      );
      assert.equal(reported.status, 200);
    }
    const still = await handleTadRequest(
      request("GET", "http://localhost/api/tad?op=comments&version=tad-14.3.13&criterion=c5"),
      store,
    );
    assert.equal(((await still.json()) as { items: unknown[] }).items.length, 1);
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
