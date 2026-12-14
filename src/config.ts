/** Fixed deployment facts. None of these are secrets. */

/** Same-origin path that nginx (and the Vite dev server) relays to the T3N testnet node,
 *  which sends no CORS headers. */
export const NODE_PATH = "/t3n";

/** Same-origin path of the EgeKey Agent Gateway's link endpoints (mcp-gateway, behind nginx). */
export const GATEWAY_PATH = "/gateway";

/** The private vault contract (agent-vault-starter, extended with lending rules). */
export const VAULT_CONTRACT = "z:a82fb7e08b1630c5ef1df746fe40663887f77951:vault";

/** The EgeKey org agent that may ask the vault yes/no questions once a user allows it. */
export const AGENT = {
  did: "did:t3n:0682316604e6d79cc80c1f3f11328eab6af67a6c",
  name: "Vault Checker",
};

export const CLAIM_PAGE = "https://docs.terminal3.io/developers/adk/get-started/prerequisites/request-test-tokens";

/** 1 credit = 1,000,000 base units. */
export const BASE_UNITS_PER_CREDIT = 1_000_000;

/** The questions the "what the agent sees" preview asks: a typical lending pre-check. */
export const PREVIEW_RULES = {
  min_age: 18,
  tax_residency_in: ["GB", "IE"],
  kyc_verified_within_months: 24,
  id_valid_for_months: 6,
  min_monthly_income_cents: 300000,
  max_debt_to_income_pct: 35,
};
