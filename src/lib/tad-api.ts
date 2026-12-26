import { TAD_DEFAULT_VERSION, TAD_DEVICE_KEY } from "@/data/tad-catalog";

export function tadApiOrigin(): string {
  const fromEnv = (import.meta.env.VITE_TAD_API_URL as string | undefined)?.trim();
  if (fromEnv) return fromEnv.replace(/\/$/, "");
  if (import.meta.env.DEV) return "http://127.0.0.1:8090";
  return "https://tad-bewertung.grok.me";
}

export function tadDeviceId(): string {
  const existing = window.localStorage.getItem(TAD_DEVICE_KEY);
  if (existing && /^[0-9a-f-]{36}$/i.test(existing)) return existing;
  const id = crypto.randomUUID();
  window.localStorage.setItem(TAD_DEVICE_KEY, id);
  return id;
}

export type TadVersion = { id: string; label: string };

export type TadConfig = {
  versions: TadVersion[];
  commentMax: number;
  minVotes: number;
};

export type TadCriterionResult = {
  id: string;
  count: number;
  average: number | null;
  distribution: number[];
  comments: { text: string; createdAt: string }[];
  commentCount: number;
};

export type TadResults = {
  n: number;
  unsupervised: {
    n: number;
    ja: number;
    nein: number;
    jaPercent: number | null;
    neinPercent: number | null;
  };
  criteria: TadCriterionResult[];
};

export type TadVotePayload = {
  deviceId: string;
  versionId: string;
  country: string;
  region: string;
  roadType: string;
  unsupervised: "ja" | "nein" | null;
  ratings: {
    criterionId: string;
    score: number | null;
    skipped: boolean;
    comment: string;
  }[];
};

async function readError(response: Response): Promise<string> {
  try {
    const body = (await response.json()) as { message?: string };
    return body.message || "Die Bewertung konnte nicht geladen werden.";
  } catch {
    return "Die Bewertung konnte nicht geladen werden.";
  }
}

export async function fetchTadConfig(): Promise<TadConfig> {
  const response = await fetch(`${tadApiOrigin()}/api/tad?op=config`);
  if (!response.ok) throw new Error(await readError(response));
  const body = (await response.json()) as TadConfig;
  if (!body.versions?.length) {
    return { versions: [TAD_DEFAULT_VERSION], commentMax: 500, minVotes: 3 };
  }
  return body;
}

export async function fetchTadResults(params: {
  version: string;
  country?: string;
  region?: string;
  road?: string;
}): Promise<TadResults> {
  const query = new URLSearchParams({ op: "results", version: params.version });
  if (params.country) query.set("country", params.country);
  if (params.region) query.set("region", params.region);
  if (params.road) query.set("road", params.road);
  const response = await fetch(`${tadApiOrigin()}/api/tad?${query}`);
  if (!response.ok) throw new Error(await readError(response));
  return (await response.json()) as TadResults;
}

export async function fetchTadComments(params: {
  version: string;
  criterion: string;
  offset: number;
  country?: string;
  region?: string;
  road?: string;
}): Promise<{ comments: { text: string; createdAt: string }[]; total: number }> {
  const query = new URLSearchParams({
    op: "comments",
    version: params.version,
    criterion: params.criterion,
    offset: String(params.offset),
  });
  if (params.country) query.set("country", params.country);
  if (params.region) query.set("region", params.region);
  if (params.road) query.set("road", params.road);
  const response = await fetch(`${tadApiOrigin()}/api/tad?${query}`);
  if (!response.ok) throw new Error(await readError(response));
  return (await response.json()) as { comments: { text: string; createdAt: string }[]; total: number };
}

export async function submitTadVote(payload: TadVotePayload): Promise<{ updated: boolean }> {
  const response = await fetch(`${tadApiOrigin()}/api/tad?op=vote`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(payload),
  });
  if (!response.ok) throw new Error(await readError(response));
  return (await response.json()) as { updated: boolean };
}
