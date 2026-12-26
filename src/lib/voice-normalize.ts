const UNIT_WORDS: Record<string, number> = {
  nol: 0,
  kosong: 0,
  satu: 1,
  se: 1,
  sebuah: 1,
  sebiji: 1,
  sebungkus: 1,
  dua: 2,
  tiga: 3,
  empat: 4,
  lima: 5,
  enam: 6,
  tujuh: 7,
  delapan: 8,
  sembilan: 9,
  sepuluh: 10,
  sebelas: 11,
};

function parseSimpleIndonesianNumberPhrase(phrase: string): number | null {
  const tokens = phrase
    .toLowerCase()
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (tokens.length === 0) return null;

  let total = 0;
  let current = 0;
  let matchedAny = false;

  for (let i = 0; i < tokens.length; i++) {
    const tok = tokens[i];

    if (/^\d+(?:[.,]\d+)?$/.test(tok)) {
      current += Number(tok.replace(",", "."));
      matchedAny = true;
      continue;
    }

    if (tok === "setengah") {
      current = current === 0 ? 0.5 : current + 0.5;
      matchedAny = true;
      continue;
    }

    if (tok === "seratus") {
      current += 100;
      matchedAny = true;
      continue;
    }
    if (tok === "seribu") {
      total += (current || 1) * 1000;
      current = 0;
      matchedAny = true;
      continue;
    }
    if (tok === "sejuta") {
      total += (current || 1) * 1_000_000;
      current = 0;
      matchedAny = true;
      continue;
    }

    if (tok in UNIT_WORDS) {
      current += UNIT_WORDS[tok];
      matchedAny = true;
      continue;
    }

    if (tok === "belas") {
      current = (current || 1) + 10;
      matchedAny = true;
      continue;
    }
    if (tok === "puluh") {
      current = (current || 1) * 10;
      matchedAny = true;
      continue;
    }
    if (tok === "ratus") {
      current = (current || 1) * 100;
      matchedAny = true;
      continue;
    }
    if (tok === "ribu" || tok === "rb") {
      total += (current || 1) * 1000;
      current = 0;
      matchedAny = true;
      continue;
    }
    if (tok === "juta" || tok === "jt") {
      total += (current || 1) * 1_000_000;
      current = 0;
      matchedAny = true;
      continue;
    }
    if (tok === "miliar" || tok === "milyar") {
      total += (current || 1) * 1_000_000_000;
      current = 0;
      matchedAny = true;
      continue;
    }

    return null;
  }

  if (!matchedAny) return null;
  const result = Math.round(total + current);
  return Number.isFinite(result) && result >= 0 ? result : null;
}

const NUMBER_TOKEN_PATTERN =
  "(?:setengah|seratus|seribu|sejuta|nol|kosong|satu|sebuah|sebiji|sebungkus|dua|tiga|empat|lima|enam|tujuh|delapan|sembilan|sepuluh|sebelas|belas|puluh|ratus|ribu|rb|juta|jt|miliar|milyar|\\d+(?:[.,]\\d+)?)";

const NUMBER_PHRASE_REGEX = new RegExp(
  `\\b(${NUMBER_TOKEN_PATTERN}(?:\\s+${NUMBER_TOKEN_PATTERN})*)\\b`,
  "gi"
);

/**
 * Normalizes Indonesian Speech-to-Text output:
 * - Spoken numbers ("dua puluh lima ribu", "setengah juta") -> digits
 * - Spoken email tokens ("etgmail.com", " at ", " titik ") -> "@", "."
 */
export function normalizeVoiceTranscript(raw: string): string {
  if (!raw) return "";
  let s = raw.trim().replace(/\s+/g, " ");

  // Common Indonesian STT fixes for email domains
  s = s
    .replace(/\bet\s*(gmail|yahoo|outlook|hotmail)\b/gi, "@$1")
    .replace(/\b(?:at|et|add|ad)\s+(gmail|yahoo|outlook|hotmail)\b/gi, "@$1")
    .replace(/\b(?:dot|titik)\s+(com|co\.id|id|net|org)\b/gi, ".$1")
    .replace(/\b(gmail|yahoo|outlook|hotmail)\s+(?:dot|titik)\s+com\b/gi, "$1.com")
    .replace(/\b(gmail|yahoo|outlook|hotmail)\s+com\b/gi, "$1.com");

  // Convert Indonesian spoken number phrases into digits
  s = s.replace(NUMBER_PHRASE_REGEX, (match) => {
    // Keep pure single digits untouched
    if (/^\d+(?:[.,]\d+)?$/.test(match.trim())) return match;
    const parsed = parseSimpleIndonesianNumberPhrase(match);
    return parsed !== null ? String(parsed) : match;
  });

  return s.replace(/\s+/g, " ").trim();
}

/**
 * Attempts to turn a spoken email phrase like "iqbal nuris smd etgmail.com"
 * into "iqbalnurissmd@gmail.com".
 */
export function normalizeSpokenEmail(raw: string): string | null {
  if (!raw) return null;
  let s = normalizeVoiceTranscript(raw).toLowerCase();
  s = s
    .replace(/\s+(?:at|et|keong)\s+/g, "@")
    .replace(/\s+(?:dot|titik)\s+/g, ".")
    .replace(/\s*@\s*/g, "@")
    .replace(/\s*\.\s*/g, ".")
    .replace(/\b(?:underscore|garis\s+bawah)\b/g, "_")
    .replace(/\b(?:strip|dash|tanda\s+hubung)\b/g, "-")
    .replace(/\s+/g, "");

  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s) ? s : null;
}
