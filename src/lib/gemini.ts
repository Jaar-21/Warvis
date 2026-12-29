export const PRIMARY_GEMINI_MODEL = "gemini-4-hydrogen";

export const FALLBACK_GEMINI_MODELS = [
  "gemini-3.5-flash",
  "gemini-3.5-flash-lite",
] as const;

export function getGeminiModelChain(): string[] {
  const configured = process.env.GEMINI_MODEL?.trim() || PRIMARY_GEMINI_MODEL;
  return Array.from(
    new Set([configured, ...FALLBACK_GEMINI_MODELS].filter(Boolean))
  );
}
