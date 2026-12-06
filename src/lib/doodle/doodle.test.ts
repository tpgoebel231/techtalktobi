import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, beforeEach, describe, it } from "node:test";
import { isDoodlePath } from "../clean-routes.ts";
import { handleDoodleRequest, resetDoodleRateLimit } from "./http.server.ts";
import {
  addRangeToDays,
  optionsFromDraft,
  parseCreateBody,
  scoreOptions,
  type PublicPoll,
} from "./model.ts";
import { createFsDoodleStore, createMemoryDoodleStore, type DoodleStore } from "./store.server.ts";
import { todayIsoInZone, zonedMinutesToUtc } from "./time.ts";

const NOW = Date.parse("2026-12-06T12:00:00.000Z");

function slot(startUtc: string): { startUtc: string } {
  return { startUtc };
}

function berlinMorning(): string {
  return zonedMinutesToUtc("2026-12-08", 9 * 60, "Europe/Berlin").toISOString();
}

function berlinLater(): string {
  return zonedMinutesToUtc("2026-12-08", 10 * 60, "Europe/Berlin").toISOString();
}

function createBody(starts: string[] = [berlinMorning(), berlinLater()]) {
  return {
    title: "Thursday sync",
    hostTimezone: "Europe/Berlin",
    slotMinutes: 60,
    options: starts.map(slot),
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

async function read(response: Response): Promise<Record<string, unknown>> {
  return (await response.json()) as Record<string, unknown>;
}

describe("time and scoring", () => {
  it("converts Berlin winter and summer civil times to UTC", () => {
    assert.equal(
      zonedMinutesToUtc("2026-12-07", 9 * 60, "Europe/Berlin").toISOString(),
      "2026-12-07T08:00:00.000Z",
    );
    assert.equal(
      zonedMinutesToUtc("2026-07-07", 9 * 60, "Europe/Berlin").toISOString(),
      "2026-07-07T07:00:00.000Z",
    );
  });

  it("builds non-overlapping slots and highlights the most yeses", () => {
    const days = addRangeToDays(
      [
        { date: "2026-12-08", starts: [] },
        { date: "2026-12-09", starts: [] },
      ],
      9 * 60,
      12 * 60,
      90,
    );
    const options = optionsFromDraft(days, 90, "Europe/Berlin");
    assert.equal(options.length, 4);
    assert.equal(options[0]?.startUtc, "2026-12-08T08:00:00.000Z");
    assert.equal(options[1]?.endUtc, "2026-12-08T11:00:00.000Z");

    const ids = ["a", "b"];
    const scored = scoreOptions(
      [
        { votes: { a: "yes", b: "maybe" } },
        { votes: { a: "yes", b: "yes" } },
        { votes: { b: "yes" } },
      ],
      ids,
    );
    assert.deepEqual(scored.scores.a, { yes: 2, maybe: 0 });
    assert.deepEqual(scored.scores.b, { yes: 2, maybe: 1 });
    assert.deepEqual(scored.bestIds, ["b"]);
  });

  it("rejects a poll with no times and a name that is too long", () => {
    const empty = parseCreateBody({ ...createBody(), options: [] }, NOW);
    assert.equal(empty.ok, false);
    const long = parseCreateBody({ ...createBody(), title: "x".repeat(81) }, NOW);
    assert.equal(long.ok, false);
  });
});

describe("poll API", () => {
  let store: DoodleStore;

  beforeEach(() => {
    store = createMemoryDoodleStore();
    resetDoodleRateLimit();
  });

  async function create(ip = "203.0.113.10") {
    const response = await handleDoodleRequest(
      request("POST", "http://localhost/api/doodle", createBody(), { "x-forwarded-for": ip }),
      store,
    );
    assert.equal(response.status, 201);
    const body = await read(response);
    assert.match(String(body.sharePath), /^\/doodle\/[A-Za-z0-9_-]{22}$/);
    assert.match(String(body.adminPath), /key=[A-Za-z0-9_-]{43}$/);
    assert.equal(JSON.stringify(body).includes("adminTokenHash"), false);
    return body as { id: string; adminToken: string; sharePath: string; adminPath: string };
  }

  it("creates a poll, hides the admin secret, and records two responses", async () => {
    const created = await create();
    const loaded = await handleDoodleRequest(
      request("GET", `http://localhost/api/doodle?id=${created.id}`),
      store,
    );
    assert.equal(loaded.status, 200);
    const loadedBody = await read(loaded);
    const text = JSON.stringify(loadedBody);
    assert.equal(text.includes(created.adminToken), false);
    assert.equal(text.includes("adminToken"), false);
    assert.equal(text.includes("editToken"), false);

    const first = await handleDoodleRequest(
      request(
        "POST",
        `http://localhost/api/doodle?id=${created.id}`,
        {
          name: "Ada",
          votes: [
            { optionId: berlinMorning(), choice: "yes" },
            { optionId: berlinLater(), choice: "maybe" },
          ],
        },
        { "x-forwarded-for": "203.0.113.20" },
      ),
      store,
    );
    assert.equal(first.status, 200);
    const ada = (await read(first)) as {
      participantId: string;
      editToken: string;
      poll: PublicPoll;
    };
    assert.equal(ada.poll.participants.length, 1);
    assert.equal(ada.poll.participants[0]?.name, "Ada");

    const second = await handleDoodleRequest(
      request(
        "POST",
        `http://localhost/api/doodle?id=${created.id}`,
        {
          name: "Bea",
          votes: [{ optionId: berlinMorning(), choice: "yes" }],
        },
        { "x-forwarded-for": "203.0.113.21" },
      ),
      store,
    );
    assert.equal(second.status, 200);
    const both = (await read(second)).poll as PublicPoll;
    assert.equal(both.participants.length, 2);
    assert.deepEqual(
      scoreOptions(
        both.participants,
        both.options.map((option) => option.id),
      ).bestIds,
      [berlinMorning()],
    );

    const edited = await handleDoodleRequest(
      request(
        "POST",
        `http://localhost/api/doodle?id=${created.id}`,
        {
          name: "Ada Lovelace",
          editToken: ada.editToken,
          votes: [{ optionId: berlinLater(), choice: "yes" }],
        },
        { "x-forwarded-for": "203.0.113.20" },
      ),
      store,
    );
    assert.equal(edited.status, 200);
    const after = (await read(edited)).poll as PublicPoll;
    assert.equal(after.participants.length, 2);
    const adaRow = after.participants.find((person) => person.id === ada.participantId);
    assert.equal(adaRow?.name, "Ada Lovelace");
    assert.deepEqual(adaRow?.votes, { [berlinLater()]: "yes" });

    const stranger = await handleDoodleRequest(
      request(
        "POST",
        `http://localhost/api/doodle?id=${created.id}`,
        {
          name: "Cleo",
          editToken: "nope",
          votes: [],
        },
        { "x-forwarded-for": "203.0.113.22" },
      ),
      store,
    );
    assert.equal(stranger.status, 400);
  });

  it("lets only the host change times, and keeps votes on times that stay", async () => {
    const created = await create("203.0.113.30");
    await handleDoodleRequest(
      request(
        "POST",
        `http://localhost/api/doodle?id=${created.id}`,
        {
          name: "Ada",
          votes: [
            { optionId: berlinMorning(), choice: "yes" },
            { optionId: berlinLater(), choice: "yes" },
          ],
        },
        { "x-forwarded-for": "203.0.113.31" },
      ),
      store,
    );
    const extra = zonedMinutesToUtc("2026-12-08", 11 * 60, "Europe/Berlin").toISOString();
    const denied = await handleDoodleRequest(
      request(
        "PUT",
        `http://localhost/api/doodle?id=${created.id}`,
        createBody([berlinMorning(), extra]),
        {
          "x-forwarded-for": "203.0.113.32",
        },
      ),
      store,
    );
    assert.equal(denied.status, 403);

    const updated = await handleDoodleRequest(
      request(
        "PUT",
        `http://localhost/api/doodle?id=${created.id}`,
        createBody([berlinMorning(), extra]),
        {
          "x-forwarded-for": "203.0.113.32",
          authorization: `Bearer ${created.adminToken}`,
        },
      ),
      store,
    );
    assert.equal(updated.status, 200);
    const poll = (await read(updated)).poll as PublicPoll;
    assert.deepEqual(
      poll.options.map((option) => option.id),
      [berlinMorning(), extra],
    );
    assert.deepEqual(poll.participants[0]?.votes, { [berlinMorning()]: "yes" });

    const removed = await handleDoodleRequest(
      request("DELETE", `http://localhost/api/doodle?id=${created.id}`, undefined, {
        authorization: `Bearer ${created.adminToken}`,
        "x-forwarded-for": "203.0.113.32",
      }),
      store,
    );
    assert.equal(removed.status, 200);
    const gone = await handleDoodleRequest(
      request("GET", `http://localhost/api/doodle?id=${created.id}`, undefined, {
        "x-forwarded-for": "203.0.113.33",
      }),
      store,
    );
    assert.equal(gone.status, 404);
  });

  it("rejects a foreign origin, a bad id, and a burst of creates", async () => {
    const forged = await handleDoodleRequest(
      request("POST", "http://localhost/api/doodle", createBody(), {
        origin: "https://evil.example",
        "x-forwarded-for": "203.0.113.40",
      }),
      store,
    );
    assert.equal(forged.status, 403);

    const missing = await handleDoodleRequest(
      request("GET", "http://localhost/api/doodle?id=../helga-recordings-no", undefined, {
        "x-forwarded-for": "203.0.113.41",
      }),
      store,
    );
    assert.equal(missing.status, 404);

    let last = 0;
    for (let i = 0; i < 9; i += 1) {
      const response = await handleDoodleRequest(
        request("POST", "http://localhost/api/doodle", createBody(), {
          "x-forwarded-for": "203.0.113.42",
        }),
        store,
      );
      last = response.status;
    }
    assert.equal(last, 429);
  });
});

describe("filesystem store", () => {
  let dir: string;

  after(async () => {
    if (dir) await rm(dir, { recursive: true, force: true });
  });

  it("round-trips a poll outside the web root", async () => {
    dir = await mkdtemp(join(tmpdir(), "doodle-"));
    const store = createFsDoodleStore(dir);
    resetDoodleRateLimit();
    const response = await handleDoodleRequest(
      request("POST", "http://localhost/api/doodle", createBody(), {
        "x-forwarded-for": "203.0.113.50",
      }),
      store,
    );
    const created = (await read(response)) as { id: string };
    const saved = await readFile(join(dir, "polls", `${created.id}.json`), "utf8");
    assert.equal(saved.includes('"adminToken"'), false);
    assert.match(saved, /adminTokenHash/);
    const loaded = await handleDoodleRequest(
      request("GET", `http://localhost/api/doodle?id=${created.id}`, undefined, {
        "x-forwarded-for": "203.0.113.51",
      }),
      store,
    );
    assert.equal(loaded.status, 200);
  });
});

describe("indexing", () => {
  it("treats poll URLs as unlisted and keeps them out of the sitemap", async () => {
    assert.equal(isDoodlePath("/doodle"), true);
    assert.equal(isDoodlePath("/doodle/abc"), true);
    assert.equal(isDoodlePath("/doodle-evil"), false);
    assert.equal(isDoodlePath("/en"), false);
    const robots = await readFile("public/robots.txt", "utf8");
    assert.match(robots, /Disallow:\s*\/doodle/);
    const sitemap = await readFile("public/sitemap.xml", "utf8");
    assert.doesNotMatch(sitemap, /\/doodle/);
    const today = todayIsoInZone("Europe/Berlin", new Date("2026-12-06T23:30:00.000Z"));
    assert.equal(today, "2026-12-07");
  });
});
