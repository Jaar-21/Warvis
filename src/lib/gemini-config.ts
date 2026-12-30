export type GeminiAgentName =
  | "assistant"
  | "intake"
  | "stockOut"
  | "promo"
  | "voice";

interface AgentSpec {
  apiKeyEnv: string;
  modelEnv: string;
  defaultModel: string;
  fallbackModels: string[];
}

const AGENT_SPECS: Record<GeminiAgentName, AgentSpec> = {
  assistant: {
    apiKeyEnv: "GEMINI_API_KEY_ASSISTANT",
    modelEnv: "GEMINI_MODEL_ASSISTANT",
    defaultModel: "gemini-helium",
    fallbackModels: ["gemini-2.5-flash", "gemini-3.5-flash-lite"],
  },
  intake: {
    apiKeyEnv: "GEMINI_API_KEY_INTAKE",
    modelEnv: "GEMINI_MODEL_INTAKE",
    defaultModel: "gemini-3.8-flash",
    fallbackModels: ["gemini-3.5-flash-lite", "gemini-2.5-flash"],
  },
  stockOut: {
    apiKeyEnv: "GEMINI_API_KEY_STOCK_OUT",
    modelEnv: "GEMINI_MODEL_STOCK_OUT",
    defaultModel: "gemini-3.8-flash",
    fallbackModels: ["gemini-3.5-flash-lite", "gemini-2.5-flash"],
  },
  promo: {
    apiKeyEnv: "GEMINI_API_KEY_PROMO",
    modelEnv: "GEMINI_MODEL_PROMO",
    defaultModel: "gemini-3.5-flash-lite",
    fallbackModels: ["gemini-2.5-flash"],
  },
  voice: {
    apiKeyEnv: "GEMINI_API_KEY_VOICE",
    modelEnv: "GEMINI_MODEL_VOICE",
    defaultModel: "gemini-3.5-flash-lite",
    fallbackModels: ["gemini-2.5-flash"],
  },
};

export interface AgentGeminiConfig {
  agent: GeminiAgentName;
  apiKey: string;
  apiKeyEnv: string;
  modelEnv: string;
  primaryModel: string;
  models: string[];
}

/**
 * Mengambil API key dan daftar model (utama + fallback) untuk masing-masing agent AI.
 * Jika env khusus agent belum diisi, otomatis fallback ke GOOGLE_GENERATIVE_AI_API_KEY / GEMINI_API_KEY.
 */
export function getAgentGeminiConfig(agent: GeminiAgentName): AgentGeminiConfig {
  const spec = AGENT_SPECS[agent];
  const apiKey =
    process.env[spec.apiKeyEnv]?.trim() ||
    process.env.GOOGLE_GENERATIVE_AI_API_KEY?.trim() ||
    process.env.GEMINI_API_KEY?.trim() ||
    "";

  const primaryModel =
    process.env[spec.modelEnv]?.trim() ||
    process.env.GEMINI_MODEL?.trim() ||
    spec.defaultModel;

  const seen = new Set<string>();
  const models: string[] = [];
  for (const candidate of [primaryModel, spec.defaultModel, ...spec.fallbackModels]) {
    if (candidate && !seen.has(candidate)) {
      seen.add(candidate);
      models.push(candidate);
    }
  }

  return {
    agent,
    apiKey,
    apiKeyEnv: spec.apiKeyEnv,
    modelEnv: spec.modelEnv,
    primaryModel,
    models,
  };
}

/**
 * Menjalankan pemanggilan model secara berurutan (primary -> fallback) hingga berhasil
 * atau seluruh daftar model gagal/kena limit.
 */
export async function runWithGeminiModelFallback<T>(
  models: string[],
  runner: (modelId: string) => Promise<T | null>
): Promise<{ result: T; modelUsed: string } | null> {
  for (const modelId of models) {
    try {
      const result = await runner(modelId);
      if (result !== null && result !== undefined) {
        return { result, modelUsed: modelId };
      }
    } catch {
      // Lanjut ke model fallback berikutnya jika gagal atau terkena rate-limit
    }
  }
  return null;
}
