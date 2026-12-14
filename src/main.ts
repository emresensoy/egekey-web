import {
  T3nClient,
  setEnvironment,
  setNodeUrl,
  getNodeUrl,
  loadWasmComponent,
  resolveTrustAnchor,
  createEmailOtpAuthInput,
  createEthAuthInput,
  metamask_get_address,
  metamask_sign,
  getContractVersion,
  fanOutGrant,
  type BoundGrant,
  type ActivityEntry,
  type GuestToHostHandlers,
} from "@terminal3/t3n-sdk";
import { AGENT, BASE_UNITS_PER_CREDIT, CLAIM_PAGE, NODE_PATH, PREVIEW_RULES, VAULT_CONTRACT } from "./config";
import { EXAMPLE, fillForm, readForm, renderForm } from "./record";

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;

setEnvironment("testnet");
const nodeUrl = `${location.origin}${NODE_PATH}`;
setNodeUrl(nodeUrl);

let t3n: T3nClient;
let myDid = "";

function status(id: string, text: string, kind: "" | "ok" | "error" = "") {
  const el = $(id);
  el.textContent = text;
  el.className = `status ${kind}`;
}

/** Turns SDK errors into something a user can act on. */
function explain(err: unknown): string {
  const msg = err instanceof Error ? err.message : String(err);
  if (/insufficient.?credit|credit_exhausted/i.test(msg)) return "Your account has no test credits left. Claim credits on the Terminal 3 claim page, then sign in with that account.";
  if (/no.?record|NoRecord/i.test(msg)) return "You have no sealed record yet. Seal one in step 1.";
  if (/user rejected|denied transaction|4001/i.test(msg)) return "You cancelled the request in your wallet.";
  return msg;
}

/** Runs an action with its button disabled; reports failure in the section's status line. */
async function run(button: HTMLButtonElement, statusId: string, busy: string, action: () => Promise<void>) {
  button.disabled = true;
  status(statusId, busy);
  try {
    await action();
  } catch (err) {
    console.error(err);
    status(statusId, explain(err), "error");
  } finally {
    button.disabled = false;
  }
}

async function newClient(handlers?: GuestToHostHandlers) {
  const client = new T3nClient({
    baseUrl: nodeUrl,
    trustAnchor: await resolveTrustAnchor("testnet", { baseUrl: nodeUrl }), // verifies the enclave
    wasmComponent: await loadWasmComponent(),
    handlers,
  });
  await client.handshake();
  return client;
}

// ---- Sign-in ----

($("claim-link") as HTMLAnchorElement).href = CLAIM_PAGE;

$("email-form").addEventListener("submit", async (ev) => {
  ev.preventDefault();
  const email = $<HTMLInputElement>("email").value.trim();
  const button = $("email-form").querySelector("button")!;
  await run(button, "signin-status", "Connecting to the enclave…", async () => {
    const client = await newClient();
    const otpForm = $<HTMLFormElement>("otp-form");
    const getOtpCode = () =>
      new Promise<string>((resolve) => {
        status("signin-status", `We sent a code to ${email}.`);
        otpForm.hidden = false;
        $<HTMLInputElement>("otp").focus();
        otpForm.onsubmit = (e) => {
          e.preventDefault();
          otpForm.querySelector("button")!.disabled = true;
          status("signin-status", "Checking the code…");
          resolve($<HTMLInputElement>("otp").value.trim());
        };
      });
    const did = await client.authenticate(createEmailOtpAuthInput({ email, getOtpCode }));
    await signedIn(client, did.value, email);
  });
  $<HTMLFormElement>("otp-form").querySelector("button")!.disabled = false;
});

$("wallet-btn").addEventListener("click", async () => {
  await run($<HTMLButtonElement>("wallet-btn"), "signin-status", "Waiting for your wallet…", async () => {
    if (!("ethereum" in window)) throw new Error("No browser wallet found. Install one, or sign in with email.");
    const address = (await metamask_get_address()).toLowerCase();
    const client = await newClient({ EthSign: metamask_sign(address) });
    status("signin-status", "Sign the Terminal 3 sign-in message in your wallet…");
    const did = await client.authenticate(createEthAuthInput(address));
    await signedIn(client, did.value, address);
  });
});

async function signedIn(client: T3nClient, did: string, label: string) {
  t3n = client;
  myDid = did;
  $("signin").hidden = true;
  $("app").hidden = false;
  const who = $("who");
  who.hidden = false;
  who.innerHTML = "";
  who.append(label, document.createElement("br"), Object.assign(document.createElement("code"), { textContent: did }));
  await Promise.all([refreshCredits(), refreshGrants(), refreshLog()]);
}

async function refreshCredits() {
  try {
    const balance = await t3n.getBalance();
    const credits = balance.available / BASE_UNITS_PER_CREDIT;
    $("credits").textContent = `${credits.toLocaleString(undefined, { maximumFractionDigits: 2 })} test credits`;
    if (credits <= 0) status("record-status", explain(new Error("insufficient credit")), "error");
  } catch (err) {
    $("credits").textContent = "";
    console.error(err);
  }
}

// ---- 1. Record ----

const recordForm = $<HTMLFormElement>("record-form");
renderForm(recordForm);
$("example-btn").addEventListener("click", () => fillForm(recordForm, EXAMPLE));

let vaultVersion: string | undefined;
async function vault(fn: "store" | "check" | "forget", input: unknown) {
  vaultVersion ??= await getContractVersion(getNodeUrl(), VAULT_CONTRACT);
  return t3n.executeAndDecode({ contract_id: VAULT_CONTRACT, contract_version: vaultVersion, function_name: fn, input }) as Promise<any>;
}

$("store-btn").addEventListener("click", () => {
  if (!recordForm.reportValidity()) return;
  return run($<HTMLButtonElement>("store-btn"), "record-status", "Sealing your record in the enclave…", async () => {
    await vault("store", readForm(recordForm));
    recordForm.reset(); // the values leave the page once sealed
    status("record-status", "Sealed. The form is cleared: the values now live only inside the enclave.", "ok");
    await Promise.all([refreshCredits(), refreshLog()]);
  });
});

$("forget-btn").addEventListener("click", () => {
  if (!confirm("Delete your sealed record? Agents will no longer get answers about you.")) return;
  return run($<HTMLButtonElement>("forget-btn"), "record-status", "Deleting…", async () => {
    const res = await vault("forget", {});
    status("record-status", res?.deleted ? "Your record is deleted." : "There was no record to delete.", "ok");
    await Promise.all([refreshCredits(), refreshLog()]);
  });
});

// ---- 2. Agent access ----

$("agent-name").textContent = AGENT.name;
$("agent-did").textContent = AGENT.did;

const isAgentCheck = (g: BoundGrant) => g.grantee === AGENT.did && g.contract_id === VAULT_CONTRACT && g.function === "check";
let agentAllowed = false;

async function refreshGrants() {
  const doc = await t3n.getMemberDelegation();
  agentAllowed = doc.grants.some(isAgentCheck);
  const btn = $<HTMLButtonElement>("grant-btn");
  btn.textContent = agentAllowed ? "Revoke access" : "Allow";
  btn.className = agentAllowed ? "danger" : "";
  const rows = doc.grants.map((g) => {
    const tr = document.createElement("tr");
    for (const text of [g.grantee === AGENT.did ? AGENT.name : g.grantee, g.contract_id, g.function]) tr.append(Object.assign(document.createElement("td"), { textContent: text }));
    const revoke = Object.assign(document.createElement("button"), { textContent: "Revoke", className: "danger small", type: "button" });
    revoke.onclick = () => run(revoke, "grant-status", "Revoking…", () => revokeWhere((x) => x.grantee === g.grantee && x.contract_id === g.contract_id && x.function === g.function));
    const td = document.createElement("td");
    td.append(revoke);
    tr.append(td);
    return tr;
  });
  if (!rows.length) rows.push(Object.assign(document.createElement("tr"), { innerHTML: '<td colspan="4">No delegations.</td>' }));
  $("grants").querySelector("tbody")!.replaceChildren(...rows);
}

/** member-delegation-update replaces the whole document, so read it fresh and write back the rest. */
async function revokeWhere(match: (g: BoundGrant) => boolean) {
  const doc = await t3n.getMemberDelegation();
  await t3n.memberDelegationUpdate({ grants: doc.grants.filter((g) => !match(g)), discover_dids: doc.discover_dids });
  await Promise.all([refreshGrants(), refreshCredits(), refreshLog()]);
  status("grant-status", "Access revoked.", "ok");
}

$("grant-btn").addEventListener("click", () => {
  const btn = $<HTMLButtonElement>("grant-btn");
  if (agentAllowed) return run(btn, "grant-status", "Revoking…", () => revokeWhere(isAgentCheck));
  return run(btn, "grant-status", "Allowing…", async () => {
    await t3n.updateMemberDelegation(
      fanOutGrant<BoundGrant>({ grantee: AGENT.did, contract_id: VAULT_CONTRACT, scopes: [], allowed_hosts: [] }, ["check"]),
    );
    await Promise.all([refreshGrants(), refreshCredits(), refreshLog()]);
    status("grant-status", `${AGENT.name} may now ask yes-or-no questions about your record.`, "ok");
  });
});

// ---- 3. What the agent sees ----

const RULE_LABELS: Record<string, string> = {
  min_age: "Aged 18 or over",
  tax_residency_in: "Tax resident in GB or IE",
  kyc_verified_within_months: "Identity verified in the last 2 years",
  id_valid_for_months: "ID valid for 6 more months",
  min_monthly_income_cents: "Net income at least 3,000 a month",
  max_debt_to_income_pct: "Debt payments at most 35% of income",
};

$("preview-btn").addEventListener("click", () =>
  run($<HTMLButtonElement>("preview-btn"), "preview-status", "Asking the enclave…", async () => {
    const res = await vault("check", { rules: PREVIEW_RULES });
    const items = Object.entries(res.answers as Record<string, boolean>).map(([rule, ok]) => {
      const li = document.createElement("li");
      li.append(RULE_LABELS[rule] ?? rule, Object.assign(document.createElement("span"), { textContent: ok ? "yes" : "no", className: ok ? "yes" : "no" }));
      return li;
    });
    $("answers").replaceChildren(...items);
    status("preview-status", "This is everything the agent would get back: no values.", "ok");
    await Promise.all([refreshCredits(), refreshLog()]);
  }),
);

// ---- 4. Activity ----

let nextSeq: number | null = null;

function shortDid(did: string) {
  if (did === myDid) return "You";
  if (did === AGENT.did) return AGENT.name;
  return did.replace(/^did:t3n:(.{6}).*(.{4})$/, "did:t3n:$1…$2");
}

function logRow(e: ActivityEntry) {
  const tr = document.createElement("tr");
  const who = e.actor === e.on_behalf_of ? shortDid(e.actor) : `${shortDid(e.actor)} for ${shortDid(e.on_behalf_of)}`;
  const contract = e.contract === VAULT_CONTRACT ? "vault" : e.contract.replace(/^tee:([^/]+)\/contracts$/, "$1");
  const labels = e.custom?.rules_asked ? ` (${e.custom.rules_asked} questions, all passed: ${e.custom.all_passed})` : "";
  const cells: [string, string?][] = [
    [new Date(e.timestamp_ms).toLocaleString()],
    [who],
    [`${e.function} · ${contract}${labels}`],
    [e.outcome, e.outcome],
  ];
  for (const [text, cls] of cells) tr.append(Object.assign(document.createElement("td"), { textContent: text, className: cls ?? "" }));
  return tr;
}

async function refreshLog(older = false) {
  const tbody = $("log").querySelector("tbody")!;
  const page = await t3n.getActivityLog({ did: myDid, limit: 25, ...(older && nextSeq !== null && { before_seq: nextSeq }) });
  const rows = page.entries.map(logRow);
  if (older) tbody.append(...rows);
  else tbody.replaceChildren(...rows);
  nextSeq = page.next_seq;
  $("log-more").hidden = nextSeq === null;
  status("log-status", tbody.children.length ? "" : "No activity yet.");
}

$("log-btn").addEventListener("click", () => run($<HTMLButtonElement>("log-btn"), "log-status", "Loading…", () => refreshLog()));
$("log-more").addEventListener("click", () => run($<HTMLButtonElement>("log-more"), "log-status", "Loading…", () => refreshLog(true)));
