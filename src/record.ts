/**
 * The vault's customer record (agent-vault-starter `CustomerRecord`, deny_unknown_fields) as a form.
 * Money is typed in major units and stored in cents.
 */

type Kind = "text" | "date" | "money" | "country" | { options: string[] };
type Field = { path: string; label: string; kind: Kind; optional?: boolean };

export const SECTIONS: { title: string; fields: Field[] }[] = [
  {
    title: "Identity",
    fields: [
      { path: "full_name", label: "Full name", kind: "text" },
      { path: "date_of_birth", label: "Date of birth", kind: "date" },
      { path: "nationality", label: "Nationality", kind: "country" },
      { path: "tax_residency", label: "Tax residency", kind: "country" },
      { path: "email", label: "Email", kind: "text" },
      { path: "phone", label: "Phone", kind: "text" },
    ],
  },
  {
    title: "Address",
    fields: [
      { path: "residential_address.line1", label: "Line 1", kind: "text" },
      { path: "residential_address.line2", label: "Line 2", kind: "text", optional: true },
      { path: "residential_address.city", label: "City", kind: "text" },
      { path: "residential_address.postcode", label: "Postcode", kind: "text" },
      { path: "residential_address.country", label: "Country", kind: "country" },
    ],
  },
  {
    title: "ID document",
    fields: [
      { path: "national_id.type", label: "Type", kind: { options: ["passport", "national_id_card", "driving_licence"] } },
      { path: "national_id.number", label: "Number", kind: "text" },
      { path: "national_id.issuing_country", label: "Issuing country", kind: "country" },
      { path: "national_id.expires_on", label: "Expires on", kind: "date" },
      { path: "kyc.status", label: "KYC status", kind: { options: ["verified", "pending", "rejected"] } },
      { path: "kyc.verified_on", label: "KYC verified on", kind: "date", optional: true },
    ],
  },
  {
    title: "Bank account",
    fields: [
      { path: "account.iban", label: "IBAN", kind: "text" },
      { path: "account.sort_code", label: "Sort code", kind: "text" },
      { path: "account.account_number", label: "Account number", kind: "text" },
      { path: "account.type", label: "Type", kind: { options: ["current", "savings"] } },
      { path: "account.currency", label: "Currency", kind: "text" },
      { path: "account.opened_on", label: "Opened on", kind: "date" },
      { path: "account.balance_cents", label: "Balance", kind: "money" },
    ],
  },
  {
    title: "Income and debt",
    fields: [
      { path: "employment.status", label: "Employment", kind: { options: ["employed", "self_employed", "unemployed", "retired", "student"] } },
      { path: "employment.employer", label: "Employer", kind: "text", optional: true },
      { path: "employment.monthly_net_income_cents", label: "Monthly net income", kind: "money" },
      { path: "liabilities.monthly_debt_payments_cents", label: "Monthly debt payments", kind: "money", optional: true },
    ],
  },
];

/** A fictitious record, for trying the panel on testnet. */
export const EXAMPLE: Record<string, string> = {
  full_name: "Alex Example",
  date_of_birth: "1990-04-12",
  nationality: "GB",
  tax_residency: "GB",
  email: "alex@example.com",
  phone: "+44 7700 900123",
  "residential_address.line1": "1 Sample Street",
  "residential_address.city": "London",
  "residential_address.postcode": "EC1A 1AA",
  "residential_address.country": "GB",
  "national_id.type": "passport",
  "national_id.number": "000000000",
  "national_id.issuing_country": "GB",
  "national_id.expires_on": "2031-04-11",
  "kyc.status": "verified",
  "kyc.verified_on": "2025-01-20",
  "account.iban": "GB82WEST12345698765432",
  "account.sort_code": "12-34-56",
  "account.account_number": "98765432",
  "account.type": "current",
  "account.currency": "GBP",
  "account.opened_on": "2019-06-03",
  "account.balance_cents": "4523.00",
  "employment.status": "employed",
  "employment.employer": "Example Ltd",
  "employment.monthly_net_income_cents": "3850.00",
  "liabilities.monthly_debt_payments_cents": "950.00",
};

export function renderForm(form: HTMLFormElement) {
  form.replaceChildren(
    ...SECTIONS.map(({ title, fields }) => {
      const set = document.createElement("fieldset");
      set.innerHTML = `<legend>${title}</legend>`;
      for (const f of fields) {
        const label = document.createElement("label");
        label.textContent = f.label + (f.optional ? " (optional)" : "");
        let input: HTMLInputElement | HTMLSelectElement;
        if (typeof f.kind === "object") {
          input = document.createElement("select");
          for (const o of f.kind.options) input.add(new Option(o.replace(/_/g, " "), o));
        } else {
          input = document.createElement("input");
          input.type = f.kind === "date" ? "date" : "text";
          if (f.kind === "money") Object.assign(input, { inputMode: "decimal", placeholder: "0.00", pattern: "\\d+(\\.\\d{1,2})?" });
          if (f.kind === "country") Object.assign(input, { maxLength: 2, placeholder: "GB", pattern: "[A-Za-z]{2}" });
        }
        input.name = f.path;
        input.required = !f.optional;
        label.append(input);
        set.append(label);
      }
      return set;
    }),
  );
}

export function fillForm(form: HTMLFormElement, values: Record<string, string>) {
  for (const [path, value] of Object.entries(values)) {
    const el = form.elements.namedItem(path) as HTMLInputElement | null;
    if (el) el.value = value;
  }
}

/** Builds the record JSON the contract expects; empty optional fields are left out. */
export function readForm(form: HTMLFormElement): Record<string, unknown> {
  const record: Record<string, any> = {};
  for (const { fields } of SECTIONS) {
    for (const f of fields) {
      const raw = (form.elements.namedItem(f.path) as HTMLInputElement).value.trim();
      if (!raw && f.optional) continue;
      let value: unknown = raw;
      if (f.kind === "money") value = Math.round(Number(raw) * 100);
      else if (f.kind === "country") value = raw.toUpperCase();
      const keys = f.path.split(".");
      let node = record;
      for (const k of keys.slice(0, -1)) node = node[k] ??= {};
      node[keys.at(-1)!] = value;
    }
  }
  return record;
}
