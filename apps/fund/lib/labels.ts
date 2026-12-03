// Free-text labels on funding links (agentName, memo) are set by whoever created the link and are UNVERIFIED
// (security review M4). They must not impersonate ASG Pay or partners, or carry links. Client-safe.

/** Compound brand names: matched even when glued to other words ("myASGPayWallet"). */
const BRAND_COMPOUNDS = ["asgpay", "asgcard", "asgcompute"];
/** Short brand names: matched as whole words only, to avoid false positives ("power", "Asgard"). */
const BRAND_WORDS = ["asg", "wert", "vercel"];

/** Collapse look-alike digits/symbols inside a word so "4SG", "A5G" or "Wer7" style tricks are caught. */
function fold(token: string) {
  return token
    .replace(/0/g, "o")
    .replace(/[4@]/g, "a")
    .replace(/[5$]/g, "s")
    .replace(/6/g, "g")
    .replace(/[1|!]/g, "l")
    .replace(/3/g, "e")
    .replace(/7/g, "t");
}

/** The brand term a label appears to use, or null. */
export function brandTerm(label: string): string | null {
  const base = label.normalize("NFKC").toLowerCase(); // NFKC also folds full-width "ＡＳＧ"
  // Only words that contain a letter get digit folding, so plain numbers ("Agent 456") are not misread.
  const words = base.split(/[^\p{L}\p{N}@$|!]+/u).filter((t) => /\p{L}/u.test(t)).map(fold);
  for (const b of BRAND_COMPOUNDS) if (words.some((w) => w.includes(b))) return b;
  for (const b of BRAND_WORDS) if (words.includes(b)) return b;
  // Spelled out with separators: "A.S.G", "a s g", "A-S-G"
  if (/(^|[^a-z])a[^a-z0-9]{1,3}s[^a-z0-9]{1,3}g([^a-z]|$)/.test(base)) return "asg";
  return null;
}

/** True when the label contains a URL or domain-like text. */
export function hasLink(label: string): boolean {
  return /(https?:\/\/|www\.|[a-z0-9-]+\.(com|io|dev|app|net|org|xyz|co|me|link|ly|gg|ai|pay|finance|money)\b)/i.test(label);
}

/** Problem with a link label at creation time (REST/MCP), or null. */
export function labelProblem(field: "agentName" | "memo", value: string): string | null {
  if (!value) return null;
  const b = brandTerm(value);
  if (b) return `${field} can't mention ASG Pay, Wert or Vercel ("${b}"): labels are set by the link creator and are not verified.`;
  if (hasLink(value)) return `${field} can't contain links or domains.`;
  return null;
}

export const UNVERIFIED_NOTE = "Name and note are set by whoever created this link. ASG Pay has not verified them.";
