/**
 * TEST ONLY: opens a page in headless Chromium with a fake window.ethereum. The fake
 * provider's personal_sign is a function exposed from this Node process, so the test key
 * (T3N_API_KEY) never enters the page.
 */
import { chromium, type Page } from "playwright";
import { Wallet, getBytes } from "ethers";

/** Launches Chromium; CHROME_PATH and CHROME_ARGS (one flag per line) override the defaults. */
export function launch() {
  return chromium.launch({
    executablePath: process.env.CHROME_PATH, // default: this Playwright's Chromium (npx playwright install chromium)
    args: process.env.CHROME_ARGS?.split("\n") ?? [],
  });
}

/** Gives `page` a fake window.ethereum that signs with `privateKey` in this Node process. */
export async function installFakeWallet(page: Page, privateKey: string) {
  const wallet = new Wallet(privateKey);
  await page.exposeFunction("__testPersonalSign", async (msgHex: string) => wallet.signMessage(getBytes(msgHex)));
  await page.addInitScript((address: string) => {
    (window as any).ethereum = {
      isMetaMask: true,
      async request({ method, params }: { method: string; params?: unknown[] }) {
        if (method === "eth_requestAccounts" || method === "eth_accounts") return [address];
        if (method === "eth_chainId") return "0x1";
        if (method === "personal_sign") {
          const [data] = params as string[];
          const hex = data.startsWith("0x") ? data : "0x" + Array.from(new TextEncoder().encode(data), (b) => b.toString(16).padStart(2, "0")).join("");
          return (window as any).__testPersonalSign(hex);
        }
        throw new Error(`fake provider: ${method} not supported`);
      },
    };
  }, wallet.address.toLowerCase());
  return wallet.address.toLowerCase();
}

export async function openWithWallet(url: string, privateKey: string) {
  const browser = await launch();
  const page = await browser.newPage();
  page.on("pageerror", (e) => console.log("[pageerror]", e.message));
  const address = await installFakeWallet(page, privateKey);
  await page.goto(url);
  return { browser, page, address };
}

export async function waitForText(page: Page, selector: string, re: RegExp, timeoutMs = 90_000) {
  await page.waitForFunction(
    ([sel, src]) => new RegExp(src).test(document.querySelector(sel)?.textContent ?? ""),
    [selector, re.source] as const,
    { timeout: timeoutMs },
  );
  return page.textContent(selector);
}
