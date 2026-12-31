import assert from "node:assert/strict";
import { after, beforeEach, describe, it } from "node:test";
import { closeDb } from "../db.ts";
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

  beforeEach(async () => {
    process.env.TAD_NOTIFY_SECRET = "test-secret";
    store = createMemoryTadStore();
    await resetTadRateLimit();
  });

  after(async () => {
    await closeDb();
  });

  it("exposes versions and criteria without software build or author scores", async () => {
    const response = await handleTadRequest(request("GET", "http://localhost/api/tad?op=config"), store);
    assert.equal(response.status, 200);
    assert.equal(response.headers.get("access-control-allow-origin"), "https://tadtracker.org");
    assert.equal(response.headers.get("cache-control"), "public, max-age=30");
    const body = (await response.json()) as {
      versions: { id: string; labels: Record<string, string>; releasedOn: string | null; sortOrder: number; current: boolean }[];
      countries: { id: string; approvedOn: string | null }[];
      allCountries: { id: string; approvedOn: string | null }[];
      regions: Record<string, string[]>;
      criteria: { id: string; text: string; textEn?: string }[];
      groups: string[];
      sections: { id: string; label: string; labelEn: string; criteria: string[] }[];
    };
    assert.deepEqual(
      body.versions.map((item) => item.id),
      ["tad-14.2.2.5", "tad-14.2.2.6", "tad-14.2.2.7", "tad-14.3.13"],
    );
    assert.equal(body.versions[0]?.labels.DE, "FSD (Supervised) 14.2.2.5");
    assert.equal(body.versions[1]?.labels.DE, "FSD (Supervised) 14.2.2.6");
    assert.equal(body.versions[2]?.labels.DE, "TAD 14.2.2.7");
    assert.equal(body.versions[3]?.labels.DE, "TAD 14.3.13");
    assert.equal(body.versions[3]?.labels.IT, "TAD 14.3.13");
    assert.equal(body.versions[3]?.current, true);
    assert.equal(body.versions.filter((item) => item.current).length, 1);
    assert.equal(body.versions[0]?.releasedOn, "2026-04-01");
    assert.equal(body.versions[3]?.releasedOn, "2026-12-04");
    assert.deepEqual(
      body.countries.map((item) => item.id).sort(),
      ["BE", "CH", "CZ", "DE", "DK", "EE", "FI", "HR", "IT", "LT", "LV", "NL", "SE", "SI", "SK"],
    );
    assert.equal(body.countries.every((item) => Boolean(item.approvedOn)), true);
    assert.equal(body.countries.some((item) => item.id === "AT"), false);
    assert.equal(body.allCountries.some((item) => item.id === "AT" && item.approvedOn === null), true);
    assert.equal(body.regions.AT, undefined);
    assert.equal(body.regions.DE?.includes("Bayern"), true);
    assert.deepEqual(body.groups, ["Standardsituationen", "Ausnahmesituationen", "Gesamtwertungen"]);
    assert.deepEqual(
      body.sections.map((item) => item.id),
      ["standard", "exception", "overall"],
    );
    assert.equal(body.sections[0]?.label, "Standardsituationen");
    assert.equal(body.sections[0]?.labelEn, "Standard situations");
    assert.equal(body.sections[1]?.labelEn, "Edge cases");
    assert.equal(body.sections[2]?.labelEn, "Overall ratings");
    assert.equal(body.sections[0]?.criteria[0], "c5");
    assert.equal(body.sections[1]?.criteria[0], "c29");
    assert.deepEqual(body.sections[2]?.criteria, ["c39", "c40", "c41", "c42", "c43"]);
    assert.equal(body.sections[2]?.label, "Gesamtwertungen");
    assert.equal(body.sections.flatMap((item) => item.criteria).length, 38);
    assert.equal(body.criteria.length, 38);
    assert.equal(body.criteria.at(-1)?.id, "c43");
    assert.equal(body.criteria.at(-1)?.text, "Angemessene Fahrerüberwachung");
    assert.equal(body.criteria.at(-1)?.textEn, "Appropriate driver monitoring");
    assert.equal((body as { minScoredCriteria?: number }).minScoredCriteria, 19);
    const dumped = JSON.stringify(body);
    assert.equal(dumped.includes("2026.45.100"), false);
    assert.equal(dumped.includes("Angehaltener Schulbus"), false);
    assert.equal(dumped.includes("scores"), false);
    assert.equal(
      body.criteria.some((item) => item.text.endsWith(" ")),
      false,
    );
    assert.equal(CRITERIA.length, 38);
  });

  it("does not serve the removed notify check or key export", async () => {
    const check = await handleTadRequest(request("GET", "http://localhost/api/tad?op=notifycheck"), store);
    assert.equal(check.status, 404);
    const exported = await handleTadRequest(request("GET", "http://localhost/api/tad?op=keyexport"), store);
    assert.equal(exported.status, 404);
    const codes = await handleTadRequest(request("GET", "http://localhost/api/tad?op=codeexport"), store);
    assert.equal(codes.status, 404);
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

  it("runs the outlier check by default and turns it off only for 0 or false", async () => {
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
      const rejected = await handleTadRequest(
        request("POST", "http://localhost/api/tad", voteBody({ deviceId: "device_outlieron001", ratings: deviant }), {
          "x-forwarded-for": "198.51.100.51",
        }),
        store,
      );
      assert.equal(rejected.status, 400);
      const rejectedBody = (await rejected.json()) as { error: string; message: string; code?: string };
      assert.equal(rejectedBody.error, "error");
      assert.equal(rejectedBody.code, undefined);
      assert.match(rejectedBody.message, /nicht gespeichert/);

      process.env.TAD_OUTLIER_CHECK = "0";
      const accepted = await handleTadRequest(
        request("POST", "http://localhost/api/tad", voteBody({ deviceId: "device_outlieroff01", ratings: deviant }), {
          "x-forwarded-for": "198.51.100.50",
        }),
        store,
      );
      assert.equal(accepted.status, 201);
    } finally {
      if (previous === undefined) delete process.env.TAD_OUTLIER_CHECK;
      else process.env.TAD_OUTLIER_CHECK = previous;
    }
  });

  it("rejects a vote with fewer than half the criteria scored, including a re-vote", async () => {
    const tooFew = Object.fromEntries(
      CRITERION_IDS.map((id, index) => [id, { score: index < 18 ? 8 : null, comment: "" }]),
    );
    const rejected = await handleTadRequest(
      request("POST", "http://localhost/api/tad", voteBody({ ratings: tooFew }), {
        "x-forwarded-for": "203.0.113.61",
      }),
      store,
    );
    assert.equal(rejected.status, 400);
    assert.deepEqual(await rejected.json(), {
      error: "error",
      message: "Bitte mindestens 19 der 38 Kriterien benoten. Die Stimme wurde nicht gespeichert.",
      code: "min_scored",
    });

    const saved = await handleTadRequest(
      request("POST", "http://localhost/api/tad", voteBody(), { "x-forwarded-for": "203.0.113.62" }),
      store,
    );
    assert.equal(saved.status, 201);
    const revote = await handleTadRequest(
      request("POST", "http://localhost/api/tad", voteBody({ ratings: tooFew }), {
        "x-forwarded-for": "203.0.113.63",
      }),
      store,
    );
    assert.equal(revote.status, 400);
    const body = (await revote.json()) as { code?: string };
    assert.equal(body.code, "min_scored");
  });

  it("rejects the same score even when one criterion is skipped", async () => {
    const same = Object.fromEntries(
      CRITERION_IDS.map((id, index) => [id, { score: index === 0 ? null : 7, comment: "" }]),
    );
    const rejected = await handleTadRequest(
      request("POST", "http://localhost/api/tad", voteBody({ ratings: same }), {
        "x-forwarded-for": "203.0.113.64",
      }),
      store,
    );
    assert.equal(rejected.status, 400);
    const body = (await rejected.json()) as { message: string; code?: string };
    assert.equal(body.message, "Bitte nicht bei jedem Kriterium dieselbe Note vergeben. Die Stimme wurde nicht gespeichert.");
    assert.equal(body.code, undefined);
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
    const created = (await first.json()) as { ok: boolean; updated: boolean; recoveryCode?: string };
    assert.equal(created.ok, true);
    assert.equal(created.updated, false);
    assert.match(created.recoveryCode ?? "", /^TAD-[0-9A-HJKMNP-TV-Z]{4}-[0-9A-HJKMNP-TV-Z]{4}-[0-9A-HJKMNP-TV-Z]{4}$/);
    const second = await handleTadRequest(
      request("POST", "http://localhost/api/tad", voteBody({ unsupervised: "ja", ratings: ratings(9) })),
      store,
    );
    assert.equal(second.status, 200);
    const payload = (await second.json()) as { updated: boolean; recoveryCode?: string };
    assert.equal(payload.updated, true);
    assert.equal(payload.recoveryCode, undefined);
  });

  it("accepts an older version and keeps recovery codes per version", async () => {
    const saved = await handleTadRequest(
      request("POST", "http://localhost/api/tad", voteBody({ versionId: "tad-14.2.2.5" }), {
        "x-forwarded-for": "203.0.113.71",
      }),
      store,
    );
    assert.equal(saved.status, 201);
    const created = (await saved.json()) as { recoveryCode: string };
    const recovered = await handleTadRequest(
      request(
        "GET",
        `http://localhost/api/tad?op=recover&code=${created.recoveryCode}&version=tad-14.2.2.5`,
      ),
      store,
    );
    assert.equal(recovered.status, 200);
    const body = (await recovered.json()) as { version: string };
    assert.equal(body.version, "tad-14.2.2.5");
    const other = await handleTadRequest(
      request(
        "GET",
        `http://localhost/api/tad?op=recover&code=${created.recoveryCode}&version=tad-14.3.13`,
      ),
      store,
    );
    assert.equal(other.status, 404);
    const results = await handleTadRequest(
      request("GET", "http://localhost/api/tad?op=results&version=tad-14.2.2.5"),
      store,
    );
    assert.equal(results.status, 200);
    const counts = await handleTadRequest(
      request("GET", "http://localhost/api/tad?op=commentcounts&version=tad-14.2.2.7"),
      store,
    );
    assert.equal(counts.status, 200);
    const comments = await handleTadRequest(
      request("GET", "http://localhost/api/tad?op=comments&version=tad-14.2.2.6&criterion=c5"),
      store,
    );
    assert.equal(comments.status, 200);
    const summaries = await handleTadRequest(
      request("GET", "http://localhost/api/tad?op=summaries&version=tad-14.2.2.5&lang=de"),
      store,
    );
    assert.equal(summaries.status, 200);
    assert.deepEqual(await summaries.json(), { summaries: [] });
  });

  it("recovers a vote by code and overwrites it with that code", async () => {
    const saved = await handleTadRequest(
      request("POST", "http://localhost/api/tad", voteBody({ generalComment: "Erste Fassung." })),
      store,
    );
    const created = (await saved.json()) as { recoveryCode: string };
    const recovered = await handleTadRequest(
      request(
        "GET",
        `http://localhost/api/tad?op=recover&code=${encodeURIComponent(created.recoveryCode.toLowerCase())}&version=tad-14.3.13`,
      ),
      store,
    );
    assert.equal(recovered.status, 200);
    const body = (await recovered.json()) as {
      deviceId: string;
      version: string;
      country: string;
      region: string;
      generalComment: string;
      ratings: Record<string, { score: number | null; comment: string }>;
    };
    assert.equal(body.deviceId, "device_aaaaaaaaaaaa");
    assert.equal(body.version, "tad-14.3.13");
    assert.equal(body.country, "DE");
    assert.equal(body.region, "Bayern");
    assert.equal(body.generalComment, "Erste Fassung.");
    assert.equal(body.ratings.c5?.score, 8);

    const missing = await handleTadRequest(
      request("GET", "http://localhost/api/tad?op=recover&code=TAD-0000-0000-0000&version=tad-14.3.13"),
      store,
    );
    assert.equal(missing.status, 404);

    const overwrite = await handleTadRequest(
      request(
        "POST",
        "http://localhost/api/tad",
        voteBody({
          deviceId: undefined,
          recoveryCode: created.recoveryCode,
          unsupervised: "ja",
          generalComment: "Zweite Fassung.",
          ratings: ratings(4),
        }),
        { "x-forwarded-for": "203.0.113.55" },
      ),
      store,
    );
    assert.equal(overwrite.status, 200);
    const updated = (await overwrite.json()) as { updated: boolean; recoveryCode?: string };
    assert.equal(updated.updated, true);
    assert.equal(updated.recoveryCode, undefined);

    const again = await handleTadRequest(
      request("GET", `http://localhost/api/tad?op=recover&code=${created.recoveryCode}&version=tad-14.3.13`),
      store,
    );
    const againBody = (await again.json()) as { generalComment: string; unsupervised: string };
    assert.equal(againBody.generalComment, "Zweite Fassung.");
    assert.equal(againBody.unsupervised, "ja");
  });

  it("issues a recovery code when an existing vote has none", async () => {
    await store.upsertVote({
      deviceId: "device_bbbbbbbbbbbb",
      versionId: "tad-14.3.13",
      country: "DE",
      region: "Hessen",
      road: "land",
      unsupervised: "nein",
      generalComment: "",
      ratings: ratings(),
    });
    const updated = await handleTadRequest(
      request(
        "POST",
        "http://localhost/api/tad",
        voteBody({ deviceId: "device_bbbbbbbbbbbb", region: "Hessen", road: "land" }),
        { "x-forwarded-for": "203.0.113.56" },
      ),
      store,
    );
    assert.equal(updated.status, 200);
    const payload = (await updated.json()) as { recoveryCode?: string };
    assert.match(payload.recoveryCode ?? "", /^TAD-/);
  });

  it("rate limits recovery lookups", async () => {
    for (let i = 0; i < 40; i++) {
      const response = await handleTadRequest(
        request("GET", "http://localhost/api/tad?op=recover&code=TAD-ZZZZ-ZZZZ-ZZZZ&version=tad-14.3.13", undefined, {
          "x-forwarded-for": "203.0.113.77",
        }),
        store,
      );
      assert.equal(response.status, 404);
    }
    const blocked = await handleTadRequest(
      request("GET", "http://localhost/api/tad?op=recover&code=TAD-ZZZZ-ZZZZ-ZZZZ&version=tad-14.3.13", undefined, {
        "x-forwarded-for": "203.0.113.77",
      }),
      store,
    );
    assert.equal(blocked.status, 429);
  });

  it("accepts the driver monitoring criterion and still reads older votes without it", async () => {
    const withScore = ratings(7);
    withScore.c43 = { score: 9, comment: "Ueberwachung passt." };
    const saved = await handleTadRequest(
      request("POST", "http://localhost/api/tad", voteBody({ deviceId: "device_c43aaaaaaaa", ratings: withScore }), {
        "x-forwarded-for": "203.0.113.43",
      }),
      store,
    );
    assert.equal(saved.status, 201);

    const omitted = ratings(6);
    omitted.c5 = { score: 5, comment: "" };
    delete omitted.c43;
    const legacy = await handleTadRequest(
      request("POST", "http://localhost/api/tad", voteBody({ deviceId: "device_c43bbbbbbbb", ratings: omitted }), {
        "x-forwarded-for": "203.0.113.44",
      }),
      store,
    );
    assert.equal(legacy.status, 201);

    const results = await handleTadRequest(
      request("GET", "http://localhost/api/tad?op=results&version=tad-14.3.13"),
      store,
    );
    assert.equal(results.status, 200);
    const body = (await results.json()) as { criteria: { id: string; count: number; average: number | null }[] };
    const monitoring = body.criteria.find((item) => item.id === "c43");
    assert.equal(monitoring?.count, 1);
    assert.equal(monitoring?.average, 9);

    const counts = await handleTadRequest(
      request("GET", "http://localhost/api/tad?op=commentcounts&version=tad-14.3.13"),
      store,
    );
    const countBody = (await counts.json()) as { counts: Record<string, number> };
    assert.equal(countBody.counts.c43, 1);

    const comments = await handleTadRequest(
      request("GET", "http://localhost/api/tad?op=comments&version=tad-14.3.13&criterion=c43"),
      store,
    );
    assert.equal(comments.status, 200);
    const commentBody = (await comments.json()) as { items: { comment: string }[] };
    assert.equal(commentBody.items[0]?.comment, "Ueberwachung passt.");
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
    assert.equal(shown.headers.get("cache-control"), "public, max-age=30");
  });

  it("returns every comment count in one response", async () => {
    const saved = await handleTadRequest(
      request(
        "POST",
        "http://localhost/api/tad",
        voteBody({
          generalComment: "Gesamt.",
          ratings: ratings(7, "Nur das erste Kriterium."),
        }),
        { "x-forwarded-for": "203.0.113.31" },
      ),
      store,
    );
    assert.equal(saved.status, 201);
    const response = await handleTadRequest(
      request("GET", "http://localhost/api/tad?op=commentcounts&version=tad-14.3.13&country=DE"),
      store,
    );
    assert.equal(response.status, 200);
    assert.equal(response.headers.get("cache-control"), "public, max-age=30");
    const body = (await response.json()) as { counts: Record<string, number> };
    assert.equal(Object.keys(body.counts).length, CRITERION_IDS.length + 1);
    assert.equal(body.counts.general, 1);
    assert.equal(body.counts[CRITERION_IDS[0] ?? ""], 1);
    assert.equal(body.counts[CRITERION_IDS[1] ?? ""], 1);
    const other = await handleTadRequest(
      request("GET", "http://localhost/api/tad?op=commentcounts&version=tad-14.3.13&country=IT"),
      store,
    );
    const otherBody = (await other.json()) as { counts: Record<string, number> };
    assert.equal(otherBody.counts.general, 0);
    assert.equal(otherBody.counts.c5, 0);
  });

  it("allows 600 public reads per IP and keeps recover at 40", async () => {
    for (let i = 0; i < 600; i++) {
      const response = await handleTadRequest(
        request("GET", "http://localhost/api/tad?op=config", undefined, { "x-forwarded-for": "203.0.113.90" }),
        store,
      );
      assert.equal(response.status, 200);
    }
    const blocked = await handleTadRequest(
      request("GET", "http://localhost/api/tad?op=results&version=tad-14.3.13", undefined, {
        "x-forwarded-for": "203.0.113.90",
      }),
      store,
    );
    assert.equal(blocked.status, 429);
    assert.equal(blocked.headers.get("cache-control"), "no-store");

    for (let i = 0; i < 40; i++) {
      const response = await handleTadRequest(
        request("GET", "http://localhost/api/tad?op=recover&code=TAD-ZZZZ-ZZZZ-ZZZZ&version=tad-14.3.13", undefined, {
          "x-forwarded-for": "203.0.113.91",
        }),
        store,
      );
      assert.equal(response.status, 404);
    }
    const recoverBlocked = await handleTadRequest(
      request("GET", "http://localhost/api/tad?op=recover&code=TAD-ZZZZ-ZZZZ-ZZZZ&version=tad-14.3.13", undefined, {
        "x-forwarded-for": "203.0.113.91",
      }),
      store,
    );
    assert.equal(recoverBlocked.status, 429);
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

  it("rate limits new votes loosely per IP and lets an existing device update", async () => {
    for (let i = 0; i < 60; i++) {
      const response = await handleTadRequest(
        request("POST", "http://localhost/api/tad", voteBody({ deviceId: `device_net_${String(i).padStart(8, "0")}` })),
        store,
      );
      assert.equal(response.status, 201);
    }
    const blocked = await handleTadRequest(
      request("POST", "http://localhost/api/tad", voteBody({ deviceId: "device_net_blocked01" })),
      store,
    );
    assert.equal(blocked.status, 429);
    assert.equal(blocked.headers.get("retry-after") !== null, true);
    const blockedBody = (await blocked.json()) as {
      error: string;
      message: string;
      messageEn: string;
      retryAfter: number;
    };
    assert.equal(blockedBody.error, "vote_rate_limited_network");
    assert.equal(blockedBody.retryAfter > 0, true);
    assert.equal(
      blockedBody.message,
      "Deine Bewertung wurde nicht gespeichert, weil über diese Internetverbindung gerade viele Bewertungen eingegangen sind. Viele Menschen teilen sich unterwegs eine Verbindung. Bitte versuch es später noch einmal oder wechsle von mobilen Daten zu WLAN.",
    );

    const updated = await handleTadRequest(
      request("POST", "http://localhost/api/tad", voteBody({ deviceId: "device_net_00000000", region: "Hessen" })),
      store,
    );
    assert.equal(updated.status, 200);
  });

  it("rate limits vote saves per device", async () => {
    const deviceId = "device_limit_device1";
    for (let i = 0; i < 10; i++) {
      const response = await handleTadRequest(
        request("POST", "http://localhost/api/tad", voteBody({ deviceId, region: i % 2 === 0 ? "Bayern" : "Hessen" }), {
          "x-forwarded-for": "203.0.113.120",
        }),
        store,
      );
      assert.equal(response.status, i === 0 ? 201 : 200);
    }
    const blocked = await handleTadRequest(
      request("POST", "http://localhost/api/tad", voteBody({ deviceId }), { "x-forwarded-for": "203.0.113.121" }),
      store,
    );
    assert.equal(blocked.status, 429);
    const body = (await blocked.json()) as { error: string; message: string; retryAfter: number };
    assert.equal(body.error, "vote_rate_limited_device");
    assert.equal(
      body.message,
      "Du hast in kurzer Zeit sehr oft gespeichert. Bitte warte ein paar Minuten und versuch es dann noch einmal.",
    );
    assert.equal(blocked.headers.get("retry-after"), String(body.retryAfter));
  });

  it("does not count validation rejections toward the network vote cap", async () => {
    const same = Object.fromEntries(CRITERION_IDS.map((id) => [id, { score: 6, comment: "" }]));
    for (let i = 0; i < 8; i++) {
      const rejected = await handleTadRequest(
        request("POST", "http://localhost/api/tad", voteBody({ deviceId: `device_bad_${String(i).padStart(8, "0")}`, ratings: same }), {
          "x-forwarded-for": "203.0.113.130",
        }),
        store,
      );
      assert.equal(rejected.status, 400);
    }
    for (let i = 0; i < 60; i++) {
      const response = await handleTadRequest(
        request("POST", "http://localhost/api/tad", voteBody({ deviceId: `device_ok_${String(i).padStart(8, "0")}` }), {
          "x-forwarded-for": "203.0.113.130",
        }),
        store,
      );
      assert.equal(response.status, 201);
    }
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
        "x-vercel-forwarded-for": "198.51.100.9",
        "x-real-ip": "198.51.100.8",
      },
    });
    assert.equal(clientIp(requestWithSpoof), "203.0.113.77");
    const vercelOnly = new Request("http://localhost/api/tad", {
      headers: { "x-vercel-forwarded-for": "198.51.100.9", "x-real-ip": "198.51.100.8" },
    });
    assert.equal(clientIp(vercelOnly), "unknown");
  });
});
