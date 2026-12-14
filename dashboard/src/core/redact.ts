// Masks anything in a log line that looks like a key or token, in case a log holds one.
const PATTERNS: Array<[RegExp, string]> = [
  [/\b(sk|pk|rk)-[A-Za-z0-9_-]{12,}/g, '$1-[hidden]'],
  [/\b(Bearer)\s+[A-Za-z0-9._~+/=-]{12,}/gi, '$1 [hidden]'],
  [/\b(api[_-]?key|token|secret|password)(["']?\s*[:=]\s*["']?)[^\s"',}]{6,}/gi, '$1$2[hidden]'],
  [/\bgh[pousr]_[A-Za-z0-9]{20,}/g, '[hidden]'],
  [/\bxox[abprs]-[A-Za-z0-9-]{10,}/g, '[hidden]'],
];

export function redact(line: string): string {
  let out = line;
  for (const [re, rep] of PATTERNS) out = out.replace(re, rep);
  return out;
}
