/**
 * Records the panel part of the demo video (docs/DEMO_SCRIPT.md, scene 4) from the live site:
 * sign in, seal the example record, allow the agent, preview its answers, read the log.
 * The wallet is the test harness's fake provider holding T3N_API_KEY (the developer DID), so
 * no wallet pop-up appears in the clip. Spends a few test credits; leaves the record sealed
 * and the agent allowed.
 *
 * Last, it creates a gateway token in step 5 (blurred in the clip). That token replaces the
 * developer DID's previous one; with GATEWAY_TOKEN_OUT set, it is written there (mode 600)
 * so the operator can put it back into EGEKEY_GATEWAY_TOKEN. It is never printed.
 *
 *   npx tsx test/demo-clip.ts [out.mp4]
 */
import { execFileSync } from "node:child_process";
import { mkdtempSync, readdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import type { Page } from "playwright";
import { installFakeWallet, launch } from "./browser-harness.js";

const url = process.env.PANEL_URL ?? "https://egekey.egerobotics.com/";
const out = resolve(process.argv[2] ?? "egekey-panel-demo.mp4");
const key = process.env.T3N_API_KEY;
if (!key) throw new Error("T3N_API_KEY is not set");
const videoDir = mkdtempSync(join(tmpdir(), "egekey-clip-"));

const browser = await launch();
const context = await browser.newContext({ viewport: { width: 1280, height: 720 }, recordVideo: { dir: videoDir, size: { width: 1280, height: 720 } } });
const page = await context.newPage();
await installFakeWallet(page, key);
page.on("dialog", (d) => d.accept());

const pause = (ms: number) => page.waitForTimeout(ms);
const until = (sel: string, re: RegExp) =>
  page.waitForFunction(([s, src]) => new RegExp(src).test(document.querySelector(s)?.textContent ?? ""), [sel, re.source] as const, { timeout: 120_000 });
async function show(page: Page, sel: string) {
  await page.locator(sel).scrollIntoViewIfNeeded();
  await page.evaluate((s) => document.querySelector(s)!.scrollIntoView({ behavior: "smooth", block: "center" }), sel);
  await pause(900);
}

await page.goto(url);
await pause(3500);
await page.click("#wallet-btn");
await page.waitForSelector("#app:not([hidden])", { timeout: 120_000 });
await until("#credits", /test credits/);
await pause(2000);

await show(page, "#record-form");
await page.click("#example-btn");
await pause(2500);
await show(page, "#store-btn");
await page.click("#store-btn");
await until("#record-status", /Sealed/);
await pause(3000);

await show(page, "#grant-btn");
await until("#grant-btn", /Allow|Revoke/);
if ((await page.textContent("#grant-btn")) === "Revoke access") {
  await page.click("#grant-btn");
  await until("#grant-status", /revoked/);
  await pause(2000);
}
await page.click("#grant-btn");
await until("#grant-status", /may now ask/);
await pause(3000);

await show(page, "#preview-btn");
await page.click("#preview-btn");
await until("#preview-status", /no values/);
await show(page, "#answers");
await pause(4000);

await show(page, "#log");
await page.click("#log-btn");
await until("#log-status", /^$|No activity/);
await pause(5000);

// Step 5: connect an AI assistant. The token is a credential: blur it on screen.
// CSSOM writes are allowed under the panel's CSP (style-src 'self'); a <style> tag is not.
await page.evaluate(() => ["link-token", "link-cmd"].forEach((id) => (document.getElementById(id)!.style.filter = "blur(6px)")));
await show(page, "#link-btn");
await page.click("#link-btn");
await until("#link-status", /Token ready/);
await show(page, "#link-result");
await pause(5000);
const token = await page.inputValue("#link-token");
if (process.env.GATEWAY_TOKEN_OUT) writeFileSync(process.env.GATEWAY_TOKEN_OUT, token + "\n", { mode: 0o600 });

await context.close();
await browser.close();
const webm = join(videoDir, readdirSync(videoDir).find((f) => f.endsWith(".webm"))!);
execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-i", webm, "-c:v", "libx264", "-pix_fmt", "yuv420p", "-movflags", "+faststart", out]);
console.log(`recorded ${out}`);
