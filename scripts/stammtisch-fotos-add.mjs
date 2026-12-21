#!/usr/bin/env node
/**
 * Add a batch of photos to the password-protected Live in Bonn photo gallery.
 *
 * Usage:
 *   STAMMTISCH_FOTOS_PASSWORD="..." node scripts/stammtisch-fotos-add.mjs <batch-dir> [--reset]
 *   STAMMTISCH_FOTOS_PASSWORD="..." node scripts/stammtisch-fotos-add.mjs <batch-dir> --prepend
 *   STAMMTISCH_FOTOS_PASSWORD="..." node scripts/stammtisch-fotos-add.mjs --init-empty
 *
 * Password MUST come from the STAMMTISCH_FOTOS_PASSWORD environment variable
 * (never a CLI argument). Existing encrypted .bin files are preserved when
 * appending new batches without --reset.
 */
import { execFileSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import {
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { extname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const REPO = fileURLToPath(new URL("..", import.meta.url));
const DEFAULT_MANIFEST = join(REPO, "src/data/live-in-bonn-fotos.enc.json");
const DEFAULT_OUT_DIR = join(REPO, "public/live-in-bonn/fotos");

const ITER = 100000;
const HASH = "SHA-256";

const SECTIONS = [
  { id: "draussen", label: "Draußen", fullMax: 1600, thumbMax: 600, fullQuality: 82, thumbQuality: 80 },
  { id: "drinnen", label: "Drinnen", fullMax: 1600, thumbMax: 600, fullQuality: 82, thumbQuality: 80 },
  { id: "trivia", label: "Denksport", fullMax: 2400, thumbMax: 600, fullQuality: 86, thumbQuality: 80 },
  { id: "danach", label: "Danach", fullMax: 1600, thumbMax: 600, fullQuality: 82, thumbQuality: 80 },
];

const IMAGE_EXTS = new Set([".jpg", ".jpeg", ".png", ".webp", ".heic", ".heif"]);
const VIDEO_EXTS = new Set([".mp4", ".mov", ".m4v"]);
// Videos: H.264 two-pass at this video bitrate (720 px short edge), AAC 128k, faststart,
// all container metadata dropped. Encrypted as raw binary in parts below GitHub's 50 MB warning.
const VIDEO_KBPS = 1500;
const CHUNK_BYTES = 40 * 1024 * 1024;

function encodeVideo(srcPath, tmpDir) {
  const out = join(tmpDir, "video.mp4");
  const poster = join(tmpDir, "poster.jpg");
  const passlog = join(tmpDir, "x264pass");
  const vf = "scale='if(gt(iw,ih),-2,720)':'if(gt(iw,ih),720,-2)'";
  const common = ["-v", "error", "-y", "-i", srcPath, "-map", "0:v:0", "-map_metadata", "-1", "-map_chapters", "-1",
    "-vf", vf, "-c:v", "libx264", "-preset", "slow", "-b:v", VIDEO_KBPS + "k", "-passlogfile", passlog];
  execFileSync("ffmpeg", [...common, "-pass", "1", "-an", "-f", "null", "/dev/null"], { stdio: "inherit" });
  execFileSync("ffmpeg", [...common, "-map", "0:a:0?", "-pass", "2", "-profile:v", "high", "-pix_fmt", "yuv420p",
    "-c:a", "aac", "-b:a", "128k", "-movflags", "+faststart", out], { stdio: "inherit" });
  execFileSync("ffmpeg", ["-v", "error", "-y", "-ss", "1", "-i", out, "-frames:v", "1", "-q:v", "2", poster], { stdio: "inherit" });
  const probe = JSON.parse(execFileSync("ffprobe", ["-v", "error", "-select_streams", "v:0",
    "-show_entries", "stream=width,height:format=duration", "-of", "json", out], { encoding: "utf8" }));
  return { file: out, poster, w: probe.streams[0].width, h: probe.streams[0].height,
    duration: Math.round(Number(probe.format.duration)) };
}

const PY_PROCESS = `
import io, json, sys
from PIL import Image, ImageOps

src_path = sys.argv[1]
full_max = int(sys.argv[2])
thumb_max = int(sys.argv[3])
full_q = int(sys.argv[4])
thumb_q = int(sys.argv[5])
full_out = sys.argv[6]
thumb_out = sys.argv[7]

with Image.open(src_path) as raw:
    transposed = ImageOps.exif_transpose(raw)
    rgb = transposed.convert("RGB")
    # Build a fresh image so zero EXIF, GPS, XMP, IPTC or comment metadata carries over.
    clean = Image.new("RGB", rgb.size)
    clean.paste(rgb)

def save_resized(img, max_edge, quality, out_path):
    copy = img.copy()
    copy.thumbnail((max_edge, max_edge), Image.Resampling.LANCZOS)
    copy.save(out_path, format="WEBP", quality=quality, method=6)
    # Verify stripped metadata on the saved file
    with Image.open(out_path) as check:
        exif = check.getexif()
        if len(exif) > 0:
            raise RuntimeError(f"EXIF remained after stripping: {len(exif)} tags")
        bad_keys = [k for k in check.info.keys() if k.lower() in ("exif", "gps", "xmp", "iptc", "comment")]
        if bad_keys:
            raise RuntimeError(f"Metadata remained in info: {bad_keys}")
        return check.size

fw, fh = save_resized(clean, full_max, full_q, full_out)
tw, th = save_resized(clean, thumb_max, thumb_q, thumb_out)
print(json.dumps({"w": fw, "h": fh, "tw": tw, "th": th}))
`;

function parseArgs(argv) {
  const opts = {
    batchDir: null,
    reset: false,
    initEmpty: false,
    prepend: false,
    manifestPath: DEFAULT_MANIFEST,
    outDir: DEFAULT_OUT_DIR,
  };
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === "--password" || a.startsWith("--password=")) {
      throw new Error("Do not pass password as a CLI arg; set STAMMTISCH_FOTOS_PASSWORD env var.");
    }
    if (a === "--reset") {
      opts.reset = true;
    } else if (a === "--prepend") {
      opts.prepend = true;
    } else if (a === "--init-empty") {
      opts.initEmpty = true;
    } else if (a === "--manifest") {
      opts.manifestPath = resolve(argv[++i]);
    } else if (a === "--out-dir") {
      opts.outDir = resolve(argv[++i]);
    } else if (!a.startsWith("-")) {
      opts.batchDir = resolve(a);
    } else {
      throw new Error(`Unknown argument: ${a}`);
    }
  }
  return opts;
}

function b64(bytes) {
  return Buffer.from(bytes).toString("base64");
}

function fromB64(str) {
  return new Uint8Array(Buffer.from(str, "base64"));
}

async function deriveKey(password, salt, iter = ITER) {
  const enc = new TextEncoder();
  const keyMaterial = await crypto.subtle.importKey(
    "raw",
    enc.encode(password),
    "PBKDF2",
    false,
    ["deriveKey"],
  );
  return crypto.subtle.deriveKey(
    { name: "PBKDF2", salt, iterations: iter, hash: HASH },
    keyMaterial,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
}

async function encryptBin(key, plainBytes) {
  const iv = randomBytes(12);
  const ct = new Uint8Array(
    await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, plainBytes),
  );
  return Buffer.concat([iv, Buffer.from(ct)]);
}

async function encryptManifest(key, salt, iter, manifest) {
  const iv = randomBytes(12);
  const plaintext = new TextEncoder().encode(JSON.stringify(manifest));
  const ct = new Uint8Array(
    await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, plaintext),
  );
  return {
    v: 1,
    kdf: "PBKDF2",
    hash: HASH,
    iter,
    salt: b64(salt),
    iv: b64(iv),
    ct: b64(ct),
  };
}

async function loadOrInitManifest(password, manifestPath, reset) {
  if (!reset && existsSync(manifestPath)) {
    const payload = JSON.parse(readFileSync(manifestPath, "utf8"));
    const salt = fromB64(payload.salt);
    const key = await deriveKey(password, salt, payload.iter);
    const raw = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: fromB64(payload.iv) },
      key,
      fromB64(payload.ct),
    );
    const manifest = JSON.parse(new TextDecoder().decode(raw));
    // Ensure section order/labels stay canonical
    manifest.sections = SECTIONS.map(({ id, label }) => ({ id, label }));
    return { key, salt, iter: payload.iter, manifest };
  }
  const salt = randomBytes(16);
  const key = await deriveKey(password, salt, ITER);
  const manifest = {
    v: 1,
    sections: SECTIONS.map(({ id, label }) => ({ id, label })),
    photos: [],
  };
  return { key, salt, iter: ITER, manifest };
}

function listImages(dir) {
  if (!existsSync(dir) || !statSync(dir).isDirectory()) return [];
  return readdirSync(dir)
    .filter((name) => IMAGE_EXTS.has(extname(name).toLowerCase()) || VIDEO_EXTS.has(extname(name).toLowerCase()))
    .sort((a, b) => a.localeCompare(b, "en", { numeric: true }))
    .map((name) => join(dir, name));
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  const password = process.env.STAMMTISCH_FOTOS_PASSWORD;
  if (!password) {
    throw new Error("Missing STAMMTISCH_FOTOS_PASSWORD environment variable.");
  }
  if (!opts.initEmpty && !opts.batchDir) {
    throw new Error("Pass a <batch-dir> path or --init-empty.");
  }

  mkdirSync(opts.outDir, { recursive: true });
  if (opts.reset) {
    for (const file of readdirSync(opts.outDir)) {
      if (file.endsWith(".bin")) rmSync(join(opts.outDir, file));
    }
  }

  const { key, salt, iter, manifest } = await loadOrInitManifest(
    password,
    opts.manifestPath,
    opts.reset,
  );

  let added = 0;
  const newPhotos = [];
  if (!opts.initEmpty && opts.batchDir) {
    const tmpDir = join(opts.outDir, `.tmp-${randomBytes(6).toString("hex")}`);
    mkdirSync(tmpDir, { recursive: true });
    try {
      for (const sec of SECTIONS) {
        const secDir = join(opts.batchDir, sec.id);
        const files = listImages(secDir);
        for (const srcPath of files) {
          const fullTmp = join(tmpDir, "full.webp");
          const thumbTmp = join(tmpDir, "thumb.webp");
          const videoInfo = VIDEO_EXTS.has(extname(srcPath).toLowerCase()) ? encodeVideo(srcPath, tmpDir) : null;
          const imageSrc = videoInfo ? videoInfo.poster : srcPath;
          const out = execFileSync(
            "python3",
            [
              "-c",
              PY_PROCESS,
              imageSrc,
              String(sec.fullMax),
              String(sec.thumbMax),
              String(sec.fullQuality),
              String(sec.thumbQuality),
              fullTmp,
              thumbTmp,
            ],
            { encoding: "utf8" },
          ).trim();
          const dims = JSON.parse(out);
          const fullName = `${randomBytes(16).toString("hex")}.bin`;
          const thumbName = `${randomBytes(16).toString("hex")}.bin`;
          const fullEnc = await encryptBin(key, readFileSync(fullTmp));
          const thumbEnc = await encryptBin(key, readFileSync(thumbTmp));
          writeFileSync(join(opts.outDir, fullName), fullEnc);
          writeFileSync(join(opts.outDir, thumbName), thumbEnc);
          let video;
          if (videoInfo) {
            const bytes = readFileSync(videoInfo.file);
            const parts = [];
            for (let off = 0; off < bytes.length; off += CHUNK_BYTES) {
              const name = randomBytes(16).toString("hex") + ".bin";
              writeFileSync(join(opts.outDir, name), await encryptBin(key, bytes.subarray(off, off + CHUNK_BYTES)));
              parts.push(name);
            }
            video = { parts, mime: "video/mp4", w: videoInfo.w, h: videoInfo.h, duration: videoInfo.duration, bytes: bytes.length };
            process.stderr.write("video: " + bytes.length + " bytes in " + parts.length + " part(s)\n");
          }
          newPhotos.push({
            id: randomBytes(8).toString("hex"),
            section: sec.id,
            thumb: thumbName,
            full: fullName,
            w: dims.w,
            h: dims.h,
            tw: dims.tw,
            th: dims.th,
            mime: "image/webp",
            ...(video ? { video } : {}),
          });
          added += 1;
        }
      }
    } finally {
      rmSync(tmpDir, { recursive: true, force: true });
    }
  }

  // --prepend puts the new photos ahead of the existing ones (section order follows array order).
  manifest.photos = opts.prepend ? [...newPhotos, ...manifest.photos] : [...manifest.photos, ...newPhotos];

  const encrypted = await encryptManifest(key, salt, iter, manifest);
  writeFileSync(opts.manifestPath, `${JSON.stringify(encrypted, null, 2)}\n`);
  process.stderr.write(
    `Updated ${opts.manifestPath}: +${added} photos (total ${manifest.photos.length}).\n`,
  );
}

main().catch((err) => {
  process.stderr.write(`Error: ${err.message}\n`);
  process.exit(1);
});
