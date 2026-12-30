// E2E test of the review page against the live API.
// LOCAL=1 serves the page from the repo file under the real origin (pre-merge check).
import { chromium } from "/workspace/web/techtalktobi/node_modules/playwright/index.mjs";
import { readFileSync } from "node:fs";

const URL = "https://techtalktobi.com/internal/";
const LOCAL = process.env.LOCAL === "1";
const PW = process.env.REVIEW_PW; // passed via env, never printed
const SHOTS = "/workspace/comment-review/screens/" + (LOCAL ? "local-" : "live-");
const html = readFileSync("/workspace/web/techtalktobi/public/internal/index.html", "utf8");
const log = (...a) => console.log(...a);
const assert = (c, m) => { if (!c) { throw new Error("ASSERT FAIL: " + m); } log("ok:", m); };

const browser = await chromium.launch({ executablePath: process.env.CHROME || undefined });
async function ctx(w, h, mobile) {
  const c = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: mobile ? 2 : 1, isMobile: !!mobile, hasTouch: !!mobile });
  if (LOCAL) await c.route(URL, (r) => r.fulfill({ status: 200, contentType: "text/html", body: html }));
  return c;
}
async function login(p, pw) {
  await p.goto(URL);
  await p.fill("#pw", pw);
  await p.click("#loginBtn");
}
async function banner(p) {
  await p.waitForFunction(() => { const b = document.getElementById("banner"); return !b.hidden && !/Saving|Loading/.test(b.textContent); }, null, { timeout: 20000 });
  return p.$eval("#banner", (b) => ({ cls: b.className, text: b.textContent }));
}
const card = (cid) => `.comment[data-cid="${cid}"]`;
async function choose(p, cid, action) { await p.click(`${card(cid)} input[value="${action}"]`, { force: true }); }

// 1. Desktop 1280x800
let c = await ctx(1280, 800);
let p = await c.newPage();
await login(p, "0000");
await p.waitForSelector("#loginMsg:not([hidden])");
assert((await p.textContent("#loginMsg")).includes("Wrong password"), "wrong password rejected in UI");
await p.screenshot({ path: SHOTS + "1280-login-wrong.png" });
await p.fill("#pw", PW);
await p.click("#loginBtn");
await p.waitForSelector(card("test-c1"));
await p.screenshot({ path: SHOTS + "1280-page1.png", fullPage: true });
assert(await p.locator(".comment").count() === 5, "5 comments on page 1");
assert(await p.locator(".video h2").count() === 2, "video headers repeat (A and B) on page 1");
assert((await p.inputValue("#r-test-c1")).startsWith("TEST REPLY 1"), "reply prefilled");
await p.fill("#r-test-c1", "TEST REPLY 1 (edited): Thanks! See 4:10.");
await choose(p, "test-c1", "post");
await choose(p, "test-c2", "skip");
await choose(p, "test-c3", "instructions");
assert(await p.isVisible("#i-test-c3"), "Instructions textbox revealed");
await p.fill("#i-test-c3", "TEST INSTRUCTION: make it shorter and ask which city they are in.");
await choose(p, "test-c4", "post");
await p.screenshot({ path: SHOTS + "1280-page1-filled.png", fullPage: true });
await p.click("#submitBtn");
let b = await banner(p);
assert(b.cls.includes("ok") && b.text.includes("Saved 4 decisions"), "success banner: " + b.text);
await p.screenshot({ path: SHOTS + "1280-page1-submitted.png", fullPage: true });
await c.close();

// 2. iPad portrait 1024x1366: lands on first open comment's page (page 1, c5 open), go to page 2
c = await ctx(1024, 1366, true);
p = await c.newPage();
await login(p, PW);
await p.waitForSelector(card("test-c5"));
assert((await p.textContent(`${card("test-c1")} .badge`)).startsWith("Saved: Post"), "saved decision shown after reload");
assert((await p.inputValue("#r-test-c1")).includes("(edited)"), "saved reply prefilled");
await choose(p, "test-c5", "post");
await p.click("#submitBtn");
b = await banner(p);
assert(b.cls.includes("ok") && b.text.includes("Saved 1 decision on page 1"), "iPad submit sends only the changed comment: " + b.text);
await p.screenshot({ path: SHOTS + "1024x1366-page1.png", fullPage: true });
await p.click("#nextBtn");
await p.waitForSelector(card("test-c6"));
assert(await p.locator(".comment").count() === 2, "page 2 has remaining 2 comments");
assert(await p.locator(".video h2").count() === 1, "video B header repeated on page 2");
await choose(p, "test-c6", "skip");
await p.click("#submitBtn");
b = await banner(p);
assert(b.cls.includes("ok"), "iPad page 2 submit ok");
await p.screenshot({ path: SHOTS + "1024x1366-page2.png", fullPage: true });
await c.close();

// 3. iPhone portrait 390x844: localStorage persistence across reload, then submit
c = await ctx(390, 844, true);
p = await c.newPage();
await login(p, PW);
await p.waitForSelector(".comment");
await p.screenshot({ path: SHOTS + "390x844-page-top.png" });
if (!(await p.$(card("test-c7")))) { await p.click("#nextBtn"); await p.waitForSelector(card("test-c7")); }
await choose(p, "test-c7", "instructions");
await p.fill("#i-test-c7", "TEST INSTRUCTION 2: draft that must survive a reload.");
await p.reload();
await p.waitForSelector(".comment");
if (!(await p.$(card("test-c7")))) { await p.click("#nextBtn"); await p.waitForSelector(card("test-c7")); }
assert((await p.inputValue("#i-test-c7")).includes("survive a reload"), "unsaved edit restored from localStorage after reload");
assert((await p.textContent(`${card("test-c7")} .badge`)) === "Unsaved changes", "unsaved badge shown");
const box = await p.$eval(card("test-c7"), (el) => { const [a, b] = el.children; return [a.getBoundingClientRect().top, b.getBoundingClientRect().top]; });
assert(box[1] > box[0] + 20, "reply stacks under comment on phone");
const overflow = await p.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
assert(!overflow, "no horizontal overflow on phone");
await p.screenshot({ path: SHOTS + "390x844-c7-draft.png", fullPage: true });
await p.click("#submitBtn");
b = await banner(p);
assert(b.cls.includes("ok"), "iPhone submit ok: " + b.text);
await p.screenshot({ path: SHOTS + "390x844-submitted.png" });
const draftsLeft = await p.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith("ttt-review-draft:")).length);
assert(draftsLeft === 0, "drafts cleared after successful submit");
await c.close();

// 4. iPhone landscape 844x390: change c2 from skip to post (latest wins)
c = await ctx(844, 390, true);
p = await c.newPage();
await login(p, PW);
await p.waitForSelector(".comment");
if (!(await p.$(card("test-c2")))) { await p.click("#prevBtn"); await p.waitForSelector(card("test-c2")); }
await p.screenshot({ path: SHOTS + "844x390-top.png" });
await choose(p, "test-c2", "post");
await p.click("#submitBtn");
b = await banner(p);
assert(b.cls.includes("ok"), "landscape submit ok");
const overflow2 = await p.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
assert(!overflow2, "no horizontal overflow in landscape");
await p.screenshot({ path: SHOTS + "844x390-submitted.png", fullPage: true });
await c.close();

// 5. Empty Instructions blocked client-side
c = await ctx(1280, 800);
p = await c.newPage();
await login(p, PW);
await p.waitForSelector(card("test-c1"));
await choose(p, "test-c1", "instructions");
await p.click("#submitBtn");
b = await banner(p);
assert(b.cls.includes("err") && b.text.includes("Instructions box is empty"), "empty instructions rejected with error banner");
await p.screenshot({ path: SHOTS + "1280-error-banner.png" });
await p.evaluate(() => localStorage.clear());
await c.close();

await browser.close();
log("E2E PASS");
