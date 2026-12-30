import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
export const config = JSON.parse(readFileSync(join(here, "config.json"), "utf8"));

function adminKey() {
  return readFileSync(config.admin_key_file, "utf8").trim();
}

export async function api(method, path, body) {
  const res = await fetch(config.api_base + path, {
    method,
    headers: {
      Authorization: `Bearer ${adminKey()}`,
      ...(body ? { "Content-Type": "application/json" } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    data = { raw: text.slice(0, 300) };
  }
  if (!res.ok) {
    console.error(`HTTP ${res.status}: ${data.error || data.raw || "error"}`);
    process.exit(1);
  }
  return data;
}
