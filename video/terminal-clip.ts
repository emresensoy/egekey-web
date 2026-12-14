/**
 * Records a real command run as a terminal-style video clip for the demo video.
 *
 * The command really runs (in `cwd`, with this process's environment); its output is captured
 * with timestamps, saved next to the clip as <name>.json, and replayed in a terminal-looking
 * page recorded by Playwright. Only the waits are shortened (each gap is capped at MAX_GAP_MS);
 * the text is shown exactly as the command printed it.
 *
 *   npx tsx video/terminal-clip.ts <out dir> <name> <cwd> <command> [shown command]
 *   npx tsx video/terminal-clip.ts --replay <out dir> <name>   re-render from <name>.json, no run
 */
import { spawn } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join, resolve, basename } from "node:path";
import { launch } from "../test/browser-harness.js";

const replay = process.argv[2] === "--replay";
const [outDirArg, name, cwd, command, shownArg] = process.argv.slice(replay ? 3 : 2);
if (!outDirArg || !name || (!replay && (!cwd || !command))) {
  console.error("usage: terminal-clip.ts <out dir> <name> <cwd> <command> [shown command] | --replay <out dir> <name>");
  process.exit(2);
}
const outDir = resolve(outDirArg);
mkdirSync(outDir, { recursive: true });
// Waits are capped so idle time does not drag; CLIP_MAX_GAP_MS raises the cap for clips synced to camera footage.
const MAX_GAP_MS = Number(process.env.CLIP_MAX_GAP_MS ?? 1200);
type Transcript = { recorded_at: string; cwd: string; command: string; exit_code: number; chunks: { t: number; text: string }[] };
const transcript: Transcript = replay ? JSON.parse(readFileSync(join(outDir, `${name}.json`), "utf8")) : await record();

// ---- 1. Run the command for real and capture its output with timing ----
async function record(): Promise<Transcript> {
const shown = shownArg ?? command;
const started = Date.now();
const chunks: { t: number; text: string }[] = [];
const code = await new Promise<number>((done) => {
  const child = spawn("bash", ["-c", command], { cwd, env: process.env });
  const take = (b: Buffer) => chunks.push({ t: Date.now() - started, text: b.toString("utf8") });
  child.stdout.on("data", take);
  child.stderr.on("data", take);
  child.on("close", (c) => done(c ?? 1));
});
// A non-zero exit is kept (a refusal can be the point of the clip) but reported.
if (code !== 0) console.error(`note: command exited with ${code}; output:\n${chunks.map((c) => c.text).join("")}`);
const t: Transcript = { recorded_at: new Date(started).toISOString(), cwd: basename(cwd), command: shown, exit_code: code, chunks };
writeFileSync(join(outDir, `${name}.json`), JSON.stringify(t, null, 2) + "\n");
return t;
}

// Largest font (26px down to 20px) that fits the longest output line in the 1780px-wide
// terminal; longer lines, and the typed command, wrap.
const longest = Math.max(...transcript.chunks.flatMap((c) => c.text.split("\n").map((l) => l.length)));
const fontPx = Math.max(20, Math.min(26, Math.floor(1780 / (0.6 * longest))));

// ---- 2. Replay it in a terminal-looking page and record the page ----
const html = `<!doctype html><html><head><meta charset="utf-8"><style>
  html, body { margin: 0; width: 1920px; height: 1080px; background: #0d1117; overflow: hidden; }
  .win { position: absolute; inset: 40px; background: #010409; border: 1px solid #30363d; border-radius: 12px; overflow: hidden; display: flex; flex-direction: column; }
  .bar { flex: none; height: 44px; background: #161b22; display: flex; align-items: center; gap: 10px; padding: 0 18px; color: #8b949e; font: 20px system-ui, sans-serif; }
  .dot { width: 14px; height: 14px; border-radius: 50%; background: #30363d; }
  pre { flex: 1; overflow: hidden; margin: 0; padding: 22px 28px; color: #e6edf3; font: ${fontPx}px/1.45 "JetBrains Mono", "DejaVu Sans Mono", ui-monospace, monospace; white-space: pre-wrap; overflow-wrap: anywhere; }
  .p { color: #3ccf9e; } .bad { color: #f2877d; } .cur { background: #e6edf3; color: #010409; }
</style></head><body><div class="win"><div class="bar"><span class="dot"></span><span class="dot"></span><span class="dot"></span><span style="margin-left:14px">egekey@demo: ~/${transcript.cwd}</span></div><pre id="t"></pre></div>
<script>
  const T = ${JSON.stringify(transcript)};
  const MAX = ${MAX_GAP_MS};
  const pre = document.getElementById("t");
  const esc = (s) => s.replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[c]);
  const mark = (s) => esc(s).split("\\n").map((l) => /^!|→ (denied|error)|refused|HTTP 403|denied$/.test(l) ? '<span class="bad">' + l + "</span>" : l).join("\\n");
  let body = "";
  // Long output scrolls inside the window, like a real terminal.
  const draw = (cursor) => { pre.innerHTML = body + (cursor ? '<span class="cur"> </span>' : ""); pre.scrollTop = pre.scrollHeight; };
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  (async () => {
    const prompt = '<span class="p">$</span> ';
    draw(true); await sleep(1200);
    body = prompt;
    for (const ch of T.command) { body += esc(ch); draw(true); await sleep(38); }
    await sleep(500); body += "\\n"; draw(true);
    let last = 0;
    for (const c of T.chunks) {
      await sleep(Math.min(c.t - last, MAX)); last = c.t;
      body += mark(c.text); draw(true);
    }
    body += prompt; draw(true);
    await sleep(6000);
    window.done = true;
  })();
</script></body></html>`;

const videoDir = mkdtempSync(join(tmpdir(), "egekey-term-"));
const browser = await launch();
const context = await browser.newContext({ viewport: { width: 1920, height: 1080 }, recordVideo: { dir: videoDir, size: { width: 1920, height: 1080 } } });
const page = await context.newPage();
await page.setContent(html);
await page.waitForFunction(() => (window as any).done === true, undefined, { timeout: 300_000, polling: 250 });
await context.close();
await browser.close();
const webm = join(videoDir, readdirSync(videoDir).find((f) => f.endsWith(".webm"))!);
const out = join(outDir, `${name}.mp4`);
execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-i", webm, "-c:v", "libx264", "-pix_fmt", "yuv420p", "-movflags", "+faststart", out]);
console.log(`recorded ${out} (${transcript.chunks.length} output chunks, ${fontPx}px, transcript ${name}.json)`);
