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
    generalComment: "",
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
      origin: "https://tadtracker.org",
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
    assert.equal(response.headers.get("access-control-allow-origin"), "https://tadtracker.org");
    const body = (await response.json()) as {
      versions: { id: string; labels: Record<string, string> }[];
      countries: { id: string }[];
      criteria: { text: string }[];
    };
    assert.equal(body.versions[0]?.id, "tad-14.3.13");
    assert.equal(body.versions[0]?.labels.DE, "TAD 14.3.13");
    assert.equal(body.versions[0]?.labels.IT, "TAD 14.3.13");
    assert.deepEqual(
      body.countries.map((item) => item.id),
      ["BE", "CH", "CZ", "DE", "DK", "EE", "FI", "HR", "IT", "LT", "LV", "NL", "SI", "SK"],
    );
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

  it("does not serve the removed notify check", async () => {
    const check = await handleTadRequest(request("GET", "http://localhost/api/tad?op=notifycheck"), store);
    assert.equal(check.status, 404);
  });

  it("returns only RSA-OAEP ciphertext from the temporary key export", async () => {
    const previous = process.env.TAD_NOTIFY_SECRET;
    process.env.TAD_NOTIFY_SECRET = "export-test-secret";
    try {
      const exported = await handleTadRequest(request("GET", "http://localhost/api/tad?op=keyexport"), store);
      assert.equal(exported.status, 200);
      const body = (await exported.json()) as { alg?: string; ciphertext?: string };
      assert.equal(body.alg, "RSA-OAEP-256");
      assert.equal(typeof body.ciphertext, "string");
      assert.ok((body.ciphertext ?? "").length > 20);
      assert.equal(JSON.stringify(body).includes("export-test-secret"), false);
    } finally {
      if (previous === undefined) delete process.env.TAD_NOTIFY_SECRET;
      else process.env.TAD_NOTIFY_SECRET = previous;
    }
  });

  it("allows the TAD Tracker origins", async () => {
    for (const origin of ["https://tadtracker.org", "https://www.tadtracker.org", "https://tpgoebel231.github.io"]) {
      const preflight = await handleTadRequest(
        request("OPTIONS", "http://localhost/api/tad", undefined, { origin }),
        store,
      );
      assert.equal(preflight.status, 204);
      assert.equal(preflight.headers.get("access-control-allow-origin"), origin);
      const config = await handleTadRequest(
        request("GET", "http://localhost/api/tad?op=config", undefined, { origin }),
        store,
      );
      assert.equal(config.status, 200);
      assert.equal(config.headers.get("access-control-allow-origin"), origin);
    }
  });

  it("keeps the outlier check off unless TAD_OUTLIER_CHECK is on", async () => {
    const previous = process.env.TAD_OUTLIER_CHECK;
    delete process.env.TAD_OUTLIER_CHECK;
    try {
      for (let i = 0; i < 5; i++) {
        const saved = await handleTadRequest(
          request("POST", "http://localhost/api/tad", voteBody({ deviceId: `device_${String(i).padStart(12, "0")}`, ratings: ratings(8) }), {
            "x-forwarded-for": `198.51.100.${40 + i}`,
          }),
          store,
        );
        assert.equal(saved.status, 201);
      }
      const deviant = Object.fromEntries(
        CRITERION_IDS.map((id, index) => [id, { score: index < 6 ? 0 : 8, comment: "" }]),
      );
      const accepted = await handleTadRequest(
        request("POST", "http://localhost/api/tad", voteBody({ deviceId: "device_outlieroff01", ratings: deviant }), {
          "x-forwarded-for": "198.51.100.50",
        }),
        store,
      );
      assert.equal(accepted.status, 201);

      process.env.TAD_OUTLIER_CHECK = "1";
      const rejected = await handleTadRequest(
        request("POST", "http://localhost/api/tad", voteBody({ deviceId: "device_outlieron001", ratings: deviant }), {
          "x-forwarded-for": "198.51.100.51",
        }),
        store,
      );
      assert.equal(rejected.status, 400);
    } finally {
      if (previous === undefined) delete process.env.TAD_OUTLIER_CHECK;
      else process.env.TAD_OUTLIER_CHECK = previous;
    }
  });

  it("rejects a foreign origin", async () => {
    const response = await handleTadRequest(
      request("GET", "http://localhost/api/tad?op=config", undefined, { origin: "https://evil.example" }),
      store,
    );
    assert.equal(response.status, 403);
    const retired = await handleTadRequest(
      request("GET", "http://localhost/api/tad?op=config", undefined, { origin: "https://techtalktobi.com" }),
      store,
    );
    assert.equal(retired.status, 403);
    assert.equal(retired.headers.get("access-control-allow-origin"), null);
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

  it("shows averages from one vote and leaves spread empty", async () => {
    const saved = await handleTadRequest(
      request("POST", "http://localhost/api/tad", voteBody({ ratings: ratings(6) }), {
        "x-forwarded-for": "203.0.113.20",
      }),
      store,
    );
    assert.equal(saved.status, 201);
    const shown = await handleTadRequest(
      request("GET", "http://localhost/api/tad?op=results&version=tad-14.3.13"),
      store,
    );
    const body = (await shown.json()) as {
      voteCount: number;
      criteria: { average: number | null; stdev: number | null; count: number }[];
      unsupervised: { hidden: boolean; jaPercent: number | null };
    };
    assert.equal(body.voteCount, 1);
    assert.equal(body.criteria[0]?.count, 1);
    assert.equal(body.criteria[0]?.average, 6);
    assert.equal(body.criteria[0]?.stdev, null);
    assert.equal(body.unsupervised.hidden, false);
    assert.equal(body.unsupervised.jaPercent, 0);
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

  it("accepts an Italian vote and lists its general comment", async () => {
    const saved = await handleTadRequest(
      request(
        "POST",
        "http://localhost/api/tad",
        voteBody({
          deviceId: "demo-it-general-0001",
          country: "IT",
          region: "Lombardy",
          generalComment: "  Prima nota generale.  ",
        }),
      ),
      store,
    );
    assert.equal(saved.status, 201);
    const tooLong = await handleTadRequest(
      request(
        "POST",
        "http://localhost/api/tad",
        voteBody({
          deviceId: "demo-it-general-0002",
          country: "IT",
          region: "Lazio",
          generalComment: "x".repeat(501),
        }),
        { "x-forwarded-for": "203.0.113.41" },
      ),
      store,
    );
    assert.equal(tooLong.status, 400);
    const updated = await handleTadRequest(
      request(
        "POST",
        "http://localhost/api/tad",
        voteBody({
          deviceId: "demo-it-general-0001",
          country: "IT",
          region: "Lombardy",
          generalComment: "Nota aggiornata.",
        }),
        { "x-forwarded-for": "203.0.113.42" },
      ),
      store,
    );
    assert.equal(updated.status, 200);
    const page = await handleTadRequest(
      request("GET", "http://localhost/api/tad?op=comments&criterion=general&version=tad-14.3.13&country=IT&region=Lombardy"),
      store,
    );
    assert.equal(page.status, 200);
    const body = (await page.json()) as { items: { comment: string; country: string; region: string }[]; nextOffset: number | null };
    assert.equal(body.items.length, 1);
    assert.equal(body.items[0]?.comment, "Nota aggiornata.");
    assert.equal(body.items[0]?.country, "IT");
    assert.equal(body.items[0]?.region, "Lombardy");
    assert.equal(body.nextOffset, null);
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
