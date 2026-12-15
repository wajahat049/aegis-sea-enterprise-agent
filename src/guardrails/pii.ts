/** Local mirror of the ANONYMIZE PII rules in `infra/guardrails.tf`. */

function luhnValid(digits: string): boolean {
  let sum = 0;
  let double = false;
  for (let i = digits.length - 1; i >= 0; i--) {
    let d = Number(digits[i]);
    if (double) {
      d *= 2;
      if (d > 9) d -= 9;
    }
    sum += d;
    double = !double;
  }
  return sum % 10 === 0;
}

type PiiRule = {
  type: string;
  pattern: RegExp;
  accept?: (match: string) => boolean;
};

// Order matters: specific ID formats run before the broader phone pattern.
const RULES: PiiRule[] = [
  { type: "EMAIL", pattern: /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g },
  {
    type: "CREDIT_DEBIT_CARD_NUMBER",
    pattern: /\b(?:\d[ -]?){12,18}\d\b/g,
    accept: (m) => luhnValid(m.replace(/\D/g, "")),
  },
  { type: "SINGAPORE_NRIC", pattern: /\b[STFGM]\d{7}[A-Z]\b/g },
  { type: "MALAYSIA_MYKAD", pattern: /\b\d{6}-?\d{2}-?\d{4}\b/g },
  // Local SG numbers take a space, not a dash, so ranges like "6000-8000" survive.
  {
    type: "PHONE",
    pattern:
      /(?:\+\d{1,3}[\s-]?\(?\d{1,4}\)?[\s-]?\d{3,4}[\s-]?\d{3,4})|\b(?:01\d-?\d{7,8}|[689]\d{3} ?\d{4})\b/g,
  },
];

export type PiiRedaction = { text: string; types: string[] };

/**
 * `allowedSources`: text the caller may already see (e.g. its role-filtered
 * retrieved chunks). A match quoted verbatim from it is published policy
 * content, such as a helpdesk address, and is left in place.
 */
export function redactPii(
  input: string,
  allowedSources: readonly string[] = [],
): PiiRedaction {
  const found = new Set<string>();
  let text = input;
  for (const rule of RULES) {
    text = text.replace(rule.pattern, (match) => {
      if (rule.accept && !rule.accept(match)) return match;
      if (allowedSources.some((source) => source.includes(match))) return match;
      found.add(rule.type);
      return `{${rule.type}}`;
    });
  }
  return { text, types: [...found] };
}
