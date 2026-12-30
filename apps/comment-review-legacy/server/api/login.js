import { cors, checkPassword, issueToken, clientIp, ipKey, listAll, putVersioned, deleteMany, sleep, body } from "../lib/common.js";

const WINDOW_MS = 15 * 60 * 1000;
const MAX_FAILS_PER_IP = 8;
const MAX_FAILS_GLOBAL = 20; // caps brute force even when requests rotate IPs

const recent = (blobs) => blobs.filter((b) => Date.now() - new Date(b.uploadedAt).getTime() < WINDOW_MS);

export default async function handler(req, res) {
  if (cors(req, res, "POST")) return;
  if (req.method !== "POST") return res.status(405).json({ error: "method not allowed" });
  try {
    const ipPrefix = `ratelimit/ip-${ipKey(clientIp(req))}/`;
    const globalPrefix = "ratelimit/all/";
    const [ipAll, globalAll] = await Promise.all([listAll(ipPrefix), listAll(globalPrefix)]);
    if (recent(ipAll).length >= MAX_FAILS_PER_IP || recent(globalAll).length >= MAX_FAILS_GLOBAL) {
      await sleep(1000);
      return res.status(429).json({ error: "too many attempts, try again in 15 minutes" });
    }
    const pw = body(req)?.password;
    if (!checkPassword(pw)) {
      const mark = { at: new Date().toISOString() };
      await Promise.all([putVersioned(ipPrefix.slice(0, -1), mark), putVersioned(globalPrefix.slice(0, -1), mark)]);
      await sleep(800);
      return res.status(401).json({ error: "wrong password" });
    }
    const stale = [...ipAll, ...globalAll.filter((b) => !recent([b]).length)];
    if (stale.length) await deleteMany(stale);
    return res.status(200).json(issueToken());
  } catch (e) {
    console.error("login error", e?.message);
    return res.status(500).json({ error: "server error" });
  }
}
