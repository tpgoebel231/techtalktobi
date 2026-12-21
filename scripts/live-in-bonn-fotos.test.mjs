import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import {
  DE_ONLY_PAGES,
  LEGACY_PAGE_REDIRECTS,
  SITE_ORIGIN,
  canonicalRoutes,
  extraHeadTags,
  loadResearchPieces,
  seoForRoute,
} from "./prepare-github-pages.mjs";

const REPO = fileURLToPath(new URL("..", import.meta.url));
const source = (path) => readFileSync(new URL("../" + path, import.meta.url), "utf8");
const BANNED = ["Stie" + "fel", "Bonn" + "gasse"];

function getDetailsPasswordFromTest() {
  const detailsTest = source("scripts/live-in-bonn-details.test.mjs");
  const match = detailsTest.match(/decrypt\("([^"]+)", payload\)/);
  assert.ok(match, "expected details test decrypt call");
  return match[1];
}

async function deriveKey(password, payload) {
  const b64 = (value) => Buffer.from(value, "base64");
  const keyMaterial = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(password),
    "PBKDF2",
    false,
    ["deriveKey"],
  );
  return crypto.subtle.deriveKey(
    { name: "PBKDF2", salt: b64(payload.salt), iterations: payload.iter, hash: payload.hash },
    keyMaterial,
    { name: "AES-GCM", length: 256 },
    false,
    ["decrypt"],
  );
}

async function decryptManifest(password, payload) {
  const key = await deriveKey(password, payload);
  const raw = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv: Buffer.from(payload.iv, "base64") },
    key,
    Buffer.from(payload.ct, "base64"),
  );
  return { key, manifest: JSON.parse(new TextDecoder().decode(raw)) };
}

async function decryptBin(key, filePath) {
  const buf = readFileSync(filePath);
  assert.ok(buf.length > 28, filePath);
  const iv = buf.subarray(0, 12);
  const ct = buf.subarray(12);
  const plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv }, key, ct);
  return Buffer.from(plain);
}

test("gallery manifest and encrypted .bin files decrypt with the details password and have zero EXIF", async () => {
  const password = getDetailsPasswordFromTest();
  const payload = JSON.parse(source("src/data/live-in-bonn-fotos.enc.json"));
  assert.equal(payload.v, 1);
  assert.equal(payload.kdf, "PBKDF2");

  await assert.rejects(() => decryptManifest("wrong", payload));

  const { key, manifest } = await decryptManifest(password, payload);
  assert.equal(manifest.v, 1);
  assert.deepEqual(
    manifest.sections.map((s) => s.id),
    ["draussen", "drinnen", "trivia", "danach"],
  );
  assert.deepEqual(
    manifest.sections.map((s) => s.label),
    ["Draußen", "Drinnen", "Denksport", "Danach"],
  );
  assert.ok(Array.isArray(manifest.photos));
  assert.ok(manifest.photos.length >= 1);

  const fotosDir = join(REPO, "public/live-in-bonn/fotos");
  const diskBins = new Set(readdirSync(fotosDir).filter((f) => f.endsWith(".bin")));
  const referencedBins = new Set();

  for (const photo of manifest.photos) {
    assert.match(photo.thumb, /^[a-f0-9]{32}\.bin$/);
    assert.match(photo.full, /^[a-f0-9]{32}\.bin$/);
    assert.notEqual(photo.thumb, photo.full);
    assert.equal(photo.mime, "image/webp");
    referencedBins.add(photo.thumb);
    referencedBins.add(photo.full);
    if (photo.video) {
      assert.equal(photo.video.mime, "video/mp4");
      const parts = [];
      for (const part of photo.video.parts) {
        assert.match(part, /^[a-f0-9]{32}\.bin$/);
        assert.ok(readFileSync(join(fotosDir, part)).length < 50 * 1024 * 1024, "video part under 50 MB");
        referencedBins.add(part);
        parts.push(await decryptBin(key, join(fotosDir, part)));
      }
      const mp4 = Buffer.concat(parts);
      assert.equal(mp4.length, photo.video.bytes);
      assert.equal(mp4.subarray(4, 8).toString("ascii"), "ftyp");
      for (const atom of ["©xyz", "loci", "com.apple.quicktime.location"]) {
        assert.ok(!mp4.includes(Buffer.from(atom, "latin1")), "video metadata " + atom);
      }
    }

    const maxEdge = photo.section === "trivia" ? 2400 : 1600;
    assert.ok(Math.max(photo.w, photo.h) <= maxEdge, "full edge " + photo.w + "x" + photo.h);
    assert.ok(Math.max(photo.tw, photo.th) <= 600, "thumb edge " + photo.tw + "x" + photo.th);

    const thumbPlain = await decryptBin(key, join(fotosDir, photo.thumb));
    const fullPlain = await decryptBin(key, join(fotosDir, photo.full));
    assert.equal(thumbPlain.subarray(0, 4).toString("ascii"), "RIFF");
    assert.equal(thumbPlain.subarray(8, 12).toString("ascii"), "WEBP");
    assert.equal(fullPlain.subarray(0, 4).toString("ascii"), "RIFF");
    assert.equal(fullPlain.subarray(8, 12).toString("ascii"), "WEBP");
    assert.ok(!fullPlain.includes(Buffer.from("EXIF")), "EXIF chunk found in full WebP");
    assert.ok(!thumbPlain.includes(Buffer.from("EXIF")), "EXIF chunk found in thumb WebP");
    assert.ok(!fullPlain.includes(Buffer.from("XMP ")), "XMP chunk found in full WebP");
    assert.ok(!thumbPlain.includes(Buffer.from("XMP ")), "XMP chunk found in thumb WebP");
  }

  assert.deepEqual([...referencedBins].sort(), [...diskBins].sort());
});

test("fotos route is German-only, noindex, not in sitemap, clean route, and linked only inside unlocked details", async () => {
  const pieces = await loadResearchPieces();
  const route = "/de/live-in-bonn/fotos";
  assert.ok(canonicalRoutes(pieces).includes(route));
  assert.ok(!canonicalRoutes(pieces).includes("/en/live-in-bonn/fotos"));
  const seo = seoForRoute(route, pieces);
  assert.equal(seo.title, DE_ONLY_PAGES["live-in-bonn/fotos"].title);
  assert.equal(seo.description, DE_ONLY_PAGES["live-in-bonn/fotos"].description);
  assert.equal(seo.canonical, SITE_ORIGIN + route);
  assert.equal(seo.robots, "noindex, nofollow");
  assert.match(extraHeadTags(seo), /name="robots" content="noindex, nofollow"/);

  const sitemap = source("public/sitemap.xml");
  assert.ok(!sitemap.includes("live-in-bonn/fotos"));
  assert.equal(LEGACY_PAGE_REDIRECTS["/live-in-bonn/fotos"], route);
  assert.equal(LEGACY_PAGE_REDIRECTS["/en/live-in-bonn/fotos"], route);

  const vercel = JSON.parse(source("vercel.json"));
  assert.ok(
    vercel.redirects.some(
      (r) => r.source === "/live-in-bonn/fotos" && r.destination === route && r.permanent,
    ),
  );
  assert.ok(
    vercel.redirects.some(
      (r) => r.source === "/en/live-in-bonn/fotos" && r.destination === route && r.permanent,
    ),
  );

  const clean = source("src/lib/clean-routes.ts");
  assert.ok(clean.includes("/de/live-in-bonn/fotos"));

  const page = source("src/pages/live-in-bonn-fotos.tsx");
  const routeSrc = source("src/routes/$locale/live-in-bonn/fotos.tsx");
  assert.ok(routeSrc.includes("noindex, nofollow"));
  assert.doesNotMatch(page, /[\u2013\u2014]/);
  assert.doesNotMatch(routeSrc, /[\u2013\u2014]/);
  for (const word of BANNED) {
    assert.ok(!page.toLowerCase().includes(word.toLowerCase()), word);
    assert.ok(!routeSrc.toLowerCase().includes(word.toLowerCase()), word);
  }

  const detailsPage = source("src/pages/live-in-bonn-details.tsx");
  const [lockedBranch, unlockedBranch] = detailsPage.split("const hero = details.lokal.photos");
  assert.ok(lockedBranch && unlockedBranch);
  assert.ok(!lockedBranch.includes("/de/live-in-bonn/fotos"));
  assert.ok(unlockedBranch.includes('href="/de/live-in-bonn/fotos"'));
  assert.ok(unlockedBranch.includes("Fotos vom Stammtisch"));
});
