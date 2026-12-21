import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, it } from "node:test";
import { handleDoodleImport } from "./import.server.ts";
import { createMemoryDoodleStore } from "./store.server.ts";

const fixture = join(dirname(fileURLToPath(import.meta.url)), "../../../scripts/fixtures/realistic-export.json");
const token = "import-token-for-tests";

function request(body: unknown, headers: Record<string, string> = {}): Request {
  return new Request("http://localhost/api/doodle/import", {
    method: "POST",
    headers: { "content-type": "application/json", ...headers },
    body: JSON.stringify(body),
  });
}

describe("guarded doodle import", () => {
  it("hides the route when the import token is unset", async () => {
    const response = await handleDoodleImport(request({ items: [] }), createMemoryDoodleStore(), "");
    assert.equal(response.status, 404);
  });

  it("refuses a missing or wrong token", async () => {
    const store = createMemoryDoodleStore();
    const missing = await handleDoodleImport(request({ items: [] }), store, token);
    assert.equal(missing.status, 403);
    const wrong = await handleDoodleImport(
      request({ items: [] }, { authorization: "Bearer nope" }),
      store,
      token,
    );
    assert.equal(wrong.status, 403);
  });

  it("imports the fixture twice and keeps the old poll id", async () => {
    const store = createMemoryDoodleStore();
    const body = JSON.parse(await readFile(fixture, "utf8"));
    const first = await handleDoodleImport(
      request(body, { authorization: `Bearer ${token}` }),
      store,
      token,
    );
    assert.equal(first.status, 200);
    assert.deepEqual(await first.json(), { ok: true, polls: 2, votes: 2 });
    const second = await handleDoodleImport(
      request(body, { authorization: `Bearer ${token}` }),
      store,
      token,
    );
    assert.equal(second.status, 200);
    const poll = await store.getPoll("oldBlobPollIdAAAAAAA01");
    assert.equal(poll?.title, "Fan call January");
    assert.equal((await store.listVotes("oldBlobPollIdAAAAAAA01")).length, 2);
  });
});
