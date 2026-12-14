/**
 * Turns `claude -p --output-format stream-json --verbose` into a readable transcript for the
 * demo video: tool calls with their input, tool results, and Claude's text, exactly as sent.
 * The session id goes to the file named by the first argument, for a follow-up --resume.
 *
 *   claude -p ... --output-format stream-json --verbose | npx tsx video/claude-transcript.ts <session file>
 */
import { writeFileSync } from "node:fs";
import { createInterface } from "node:readline";

const sessionFile = process.argv[2];
const toolName = (n: string) => n.replace(/^mcp__([^_]+(?:-[^_]+)*)__/, "$1 · ");
const indent = (text: string, first: string, rest = "     ") =>
  text.split("\n").map((l, i) => (i ? rest : first) + l).join("\n");

for await (const line of createInterface({ input: process.stdin })) {
  let ev: any;
  try {
    ev = JSON.parse(line);
  } catch {
    continue;
  }
  if (ev.session_id && sessionFile) writeFileSync(sessionFile, ev.session_id);
  const content = ev.message?.content;
  if (ev.type === "assistant" && Array.isArray(content)) {
    for (const c of content) {
      if (c.type === "text" && c.text.trim()) console.log(`\n${c.text.trim()}`);
      if (c.type === "tool_use") console.log(`\n● ${toolName(c.name)}(${JSON.stringify(c.input)})`);
    }
  }
  if (ev.type === "user" && Array.isArray(content)) {
    for (const c of content) {
      if (c.type !== "tool_result") continue;
      const text = typeof c.content === "string" ? c.content : (c.content ?? []).map((x: any) => x.text ?? "").join("\n");
      console.log(indent(text.trim(), c.is_error ? "  ⎿  ! " : "  ⎿  "));
    }
  }
}
