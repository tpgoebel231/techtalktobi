import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";
import { describe, it } from "node:test";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

describe("import script", () => {
  it("loads the realistic fixture twice without duplicating rows", async () => {
    const dir = await mkdtemp(join(tmpdir(), "doodle-import-"));
    try {
      const env = {
        ...process.env,
        DATABASE_URL: "",
        DOODLE_PGLITE_DIR: dir,
        NODE_ENV: "development",
      };
      const fixture = join(root, "scripts/fixtures/realistic-export.json");
      for (let i = 0; i < 2; i += 1) {
        const result = spawnSync(
          process.execPath,
          ["--experimental-strip-types", "scripts/import-polls.mjs", fixture],
          { cwd: root, env, encoding: "utf8" },
        );
        assert.equal(result.status, 0, result.stderr || result.stdout);
        assert.match(result.stdout, /imported 2 poll\(s\) and 2 vote\(s\)/);
        assert.match(result.stdout, /database now has 2 poll\(s\) and 2 vote\(s\)/);
      }
      const exported = JSON.parse(await readFile(fixture, "utf8"));
      assert.equal(exported.items[0].poll.id, "oldBlobPollIdAAAAAAA01");
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});
