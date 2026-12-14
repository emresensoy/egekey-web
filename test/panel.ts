/**
 * End-to-end test of the built panel in headless Chromium against T3N testnet.
 *
 * Signs in with a fake browser wallet holding T3N_API_KEY (the developer DID), so it spends
 * a few test credits. It leaves the account as it found it: the example record (identical to
 * my-t3n-app/customer.json) stays sealed and the Vault Checker keeps its `check` grant.
 * A second run with a fresh random key checks the zero-credit message.
 */
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { Wallet } from "ethers";
import { openWithWallet, waitForText } from "./browser-harness.js";

// PANEL_URL tests a deployed panel instead of a local `vite preview` of dist/.
const PORT = 4173;
const url = process.env.PANEL_URL ?? `http://127.0.0.1:${PORT}/`;
const preview = process.env.PANEL_URL
  ? undefined
  : spawn("node_modules/.bin/vite", ["preview", "--host", "127.0.0.1", "--port", String(PORT), "--strictPort"], { stdio: "ignore" });
const stop = () => preview?.kill();
process.on("exit", stop);
if (preview) await new Promise((r) => setTimeout(r, 2500));

const key = process.env.T3N_API_KEY;
assert.ok(key, "T3N_API_KEY is not set");

try {
  const { browser, page } = await openWithWallet(url, key);
  page.on("dialog", (d) => d.accept());
  const click = (id: string) => page.click(`#${id}`);

  await click("wallet-btn");
  await page.waitForSelector("#app:not([hidden])", { timeout: 90_000 });
  const who = await page.textContent("#who");
  assert.match(who!, /did:t3n:a82fb7e08b1630c5ef1df746fe40663887f77951/);
  assert.match((await waitForText(page, "#credits", /test credits/))!, /test credits/);
  console.log("ok 1 - wallet sign-in shows DID and credits");

  await waitForText(page, "#grant-btn", /Allow|Revoke/);
  const initiallyAllowed = (await page.textContent("#grant-btn")) === "Revoke access";

  await click("forget-btn");
  await waitForText(page, "#record-status", /deleted|no record/);
  await click("preview-btn");
  assert.match((await waitForText(page, "#preview-status", /no sealed record/i))!, /Seal one/);
  console.log("ok 2 - delete record, then the check reports no record");

  await click("example-btn");
  await click("store-btn");
  await waitForText(page, "#record-status", /Sealed/);
  assert.equal(await page.inputValue('[name="full_name"]'), "", "form must be cleared after sealing");
  console.log("ok 3 - seal the example record; the form is cleared");

  await click("preview-btn");
  await waitForText(page, "#preview-status", /no values/);
  const answers = await page.$$eval("#answers li", (lis) => lis.map((li) => li.textContent));
  assert.equal(answers.length, 6);
  assert.ok(answers.every((a) => a!.endsWith("yes")), `expected all yes: ${answers}`);
  console.log("ok 4 - lending pre-check returns six yes answers:", answers.join(" | "));

  if (initiallyAllowed) {
    await click("grant-btn");
    await waitForText(page, "#grant-status", /revoked/);
    assert.equal(await page.textContent("#grant-btn"), "Allow");
  }
  await click("grant-btn");
  await waitForText(page, "#grant-status", /may now ask/);
  assert.equal(await page.textContent("#grant-btn"), "Revoke access");
  console.log("ok 5 - revoke and allow the agent; it ends allowed");

  const log = await page.$$eval("#log tbody tr", (trs) => trs.map((tr) => tr.textContent));
  assert.ok(log.some((r) => /check · vault/.test(r!)), "activity log shows the check");
  assert.ok(log.some((r) => /store · vault/.test(r!)), "activity log shows the store");
  console.log(`ok 6 - activity log lists ${log.length} rows, including store and check`);

  // From scratch: no record and no grant, so one click must seal the example and allow the agent.
  await click("forget-btn");
  await waitForText(page, "#record-status", /deleted/);
  await click("grant-btn");
  await waitForText(page, "#grant-status", /revoked/);
  await click("quick-btn");
  await waitForText(page, "#quick-status", /Done: your record is sealed/);
  assert.match((await page.textContent("#record-status"))!, /Sealed/, "one click sealed the example record");
  assert.equal((await page.$$eval("#answers li", (lis) => lis.length)), 6, "one click shows the six answers");
  assert.equal(await page.textContent("#grant-btn"), "Revoke access", "one click leaves the agent allowed");
  console.log("ok 7 - one-click setup from no record and no grant seals the example and allows the agent");
  await browser.close();

  const fresh = await openWithWallet(url, Wallet.createRandom().privateKey);
  await fresh.page.click("#wallet-btn");
  await fresh.page.waitForSelector("#app:not([hidden])", { timeout: 90_000 });
  assert.match((await waitForText(fresh.page, "#record-status", /credits/))!, /no test credits/);
  console.log("ok 8 - a new account with zero credits is told to claim credits");

  await fresh.page.click("#link-btn");
  const linked = await waitForText(fresh.page, "#link-status", /Token ready/, 90_000);
  assert.match(linked!, /Allow the agent in step 2/, "no grant yet, so the panel says so");
  const token = await fresh.page.inputValue("#link-token");
  assert.match(token, /^egk_[A-Za-z0-9_-]{43}$/);
  assert.match(await fresh.page.inputValue("#link-cmd"), /claude mcp add --transport http egekey https:\/\/egekey\.egerobotics\.com\/mcp --header "Authorization: Bearer egk_/);
  assert.equal(await fresh.page.textContent("#link-url-app"), "https://egekey.egerobotics.com/mcp", "Claude app steps show the server URL");
  await fresh.page.click("#link-revoke");
  await waitForText(fresh.page, "#link-status", /revoked/);
  console.log("ok 9 - wallet sign-in through the gateway issues a DID-bound token, then revokes it");
  await fresh.browser.close();
} finally {
  stop();
}
