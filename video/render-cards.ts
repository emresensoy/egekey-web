/**
 * Renders video/cards.html to 1920x1080 PNGs for the demo video (docs/DEMO_SCRIPT.md).
 * Lower thirds (testnet, pin) have a transparent background for overlaying.
 *
 *   npx tsx video/render-cards.ts <out dir>
 */
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { launch } from "../test/browser-harness.js";

const outDir = resolve(process.argv[2] ?? ".");
const cards = ["title", "problem", "diagram", "closing", "testnet", "pin"];
const browser = await launch();
const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
const src = pathToFileURL(resolve(import.meta.dirname, "cards.html")).href;
for (const card of cards) {
  await page.goto(`${src}#${card}`);
  await page.reload(); // hash-only navigation does not rerun the page script
  await page.screenshot({ path: `${outDir}/${card}.png`, omitBackground: card === "testnet" || card === "pin" });
  console.log(`${outDir}/${card}.png`);
}
await browser.close();
