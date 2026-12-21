/**
 * Decrypt the Live in Bonn photo gallery manifest and binary photo files in the browser.
 * Algorithm: AES-256-GCM with a PBKDF2-SHA-256 key derived from the visitor password.
 * Plaintext images and metadata are never stored in the repo or public directory.
 */

export type GallerySectionId = "draussen" | "drinnen" | "danach" | "trivia";

export type GallerySection = {
  id: GallerySectionId;
  label: string;
};

export const GALLERY_SECTIONS: readonly GallerySection[] = [
  { id: "draussen", label: "Draußen" },
  { id: "drinnen", label: "Drinnen" },
  { id: "danach", label: "Danach" },
  { id: "trivia", label: "TeslaTobi Trivia" },
] as const;

export type GalleryPhoto = {
  id: string;
  section: GallerySectionId;
  thumb: string;
  full: string;
  w: number;
  h: number;
  tw: number;
  th: number;
  mime: "image/webp";
};

export type GalleryManifest = {
  v: 1;
  sections: GallerySection[];
  photos: GalleryPhoto[];
};

export type EncryptedGalleryPayload = {
  v: 1;
  kdf: "PBKDF2";
  hash: "SHA-256";
  iter: number;
  salt: string;
  iv: string;
  ct: string;
};

export type UnlockedGallery = {
  manifest: GalleryManifest;
  key: CryptoKey;
};

const VALID_SECTIONS = new Set<string>(GALLERY_SECTIONS.map((s) => s.id));
const BIN_NAME_RE = /^[a-f0-9]{32}\.bin$/;

function b64ToBytes(value: string): Uint8Array<ArrayBuffer> {
  const binary = atob(value);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

async function deriveGalleryKey(
  password: string,
  payload: EncryptedGalleryPayload,
): Promise<CryptoKey> {
  const enc = new TextEncoder();
  const keyMaterial = await crypto.subtle.importKey(
    "raw",
    enc.encode(password),
    "PBKDF2",
    false,
    ["deriveKey"],
  );
  return crypto.subtle.deriveKey(
    {
      name: "PBKDF2",
      salt: b64ToBytes(payload.salt),
      iterations: payload.iter,
      hash: payload.hash,
    },
    keyMaterial,
    { name: "AES-GCM", length: 256 },
    false,
    ["decrypt"],
  );
}

export async function unlockGallery(
  password: string,
  payload: EncryptedGalleryPayload,
): Promise<UnlockedGallery> {
  if (payload.v !== 1 || payload.kdf !== "PBKDF2") {
    throw new Error("unsupported payload");
  }
  const key = await deriveGalleryKey(password, payload);
  const raw = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv: b64ToBytes(payload.iv) },
    key,
    b64ToBytes(payload.ct),
  );
  const parsed: unknown = JSON.parse(new TextDecoder().decode(raw));
  if (!isGalleryManifest(parsed)) {
    throw new Error("invalid gallery manifest");
  }
  return { manifest: parsed, key };
}

/**
 * Decrypt an opaque .bin file whose layout is [12-byte IV][AES-GCM ciphertext + tag].
 */
export async function decryptBinaryImage(
  buffer: ArrayBuffer,
  key: CryptoKey,
  mime: string,
): Promise<Blob> {
  if (buffer.byteLength <= 28) {
    throw new Error("encrypted image too short");
  }
  const iv = new Uint8Array(buffer, 0, 12);
  const ct = new Uint8Array(buffer, 12);
  const plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv }, key, ct);
  return new Blob([plain], { type: mime });
}

function isGalleryPhoto(value: unknown): value is GalleryPhoto {
  if (!value || typeof value !== "object") return false;
  const rec = value as Record<string, unknown>;
  return (
    typeof rec.id === "string" &&
    rec.id.length > 0 &&
    typeof rec.section === "string" &&
    VALID_SECTIONS.has(rec.section) &&
    typeof rec.thumb === "string" &&
    BIN_NAME_RE.test(rec.thumb) &&
    typeof rec.full === "string" &&
    BIN_NAME_RE.test(rec.full) &&
    typeof rec.w === "number" &&
    rec.w > 0 &&
    typeof rec.h === "number" &&
    rec.h > 0 &&
    typeof rec.tw === "number" &&
    rec.tw > 0 &&
    typeof rec.th === "number" &&
    rec.th > 0 &&
    rec.mime === "image/webp"
  );
}

function isGallerySection(value: unknown): value is GallerySection {
  if (!value || typeof value !== "object") return false;
  const rec = value as Record<string, unknown>;
  return (
    typeof rec.id === "string" &&
    VALID_SECTIONS.has(rec.id) &&
    typeof rec.label === "string" &&
    rec.label.length > 0
  );
}

function isGalleryManifest(value: unknown): value is GalleryManifest {
  if (!value || typeof value !== "object") return false;
  const rec = value as Record<string, unknown>;
  return (
    rec.v === 1 &&
    Array.isArray(rec.sections) &&
    rec.sections.length > 0 &&
    rec.sections.every(isGallerySection) &&
    Array.isArray(rec.photos) &&
    rec.photos.every(isGalleryPhoto)
  );
}
