import { http, unwrapEnvelope } from "@/lib/api/client";
import { AiParseError, parseAiJson, rawTextFromGenerateData } from "@/lib/ai/parse";

/**
 * Model for the generate endpoint: the latest Haiku (claude-sonnet-4-5 was retired on 2026-11-30). Extra models can be
 * listed here and are tried in order when one returns 404. The backend handles models that reject an assistant prefill,
 * and the robust parser below is the safety net for the reply format.
 */
export const AI_MODELS = ["claude-haiku-5-5"];

export type GenerateJsonOptions = {
  prompt: string;
  system?: string;
  maxTokens?: number;
  temperature?: number;
  modelCandidates?: string[];
  /** Retries once on a parse failure (not on network errors, which surface immediately). */
  retryOnParseError?: boolean;
};

/**
 * Calls POST /api/v1/claude/generate in JSON mode and returns the parsed object.
 *
 * Robustness layers: backend `responseJson` forces the output to start as JSON, the
 * brace-depth parser tolerates any trailing prose, and a single retry covers the rare case
 * the model still returns something unparseable. Throws AiParseError only after the retry.
 */
export async function generateJson<T>({
  prompt,
  system,
  maxTokens = 1024,
  temperature = 0.2,
  modelCandidates = AI_MODELS,
  retryOnParseError = true
}: GenerateJsonOptions): Promise<T> {
  const attempt = async (): Promise<T> => {
    const response = await http.post("/api/v1/claude/generate", {
      prompt,
      system,
      responseJson: true,
      modelCandidates,
      maxTokens,
      temperature
    });
    const data = unwrapEnvelope<unknown>(response.data);
    return parseAiJson<T>(rawTextFromGenerateData(data));
  };

  try {
    return await attempt();
  } catch (error) {
    // Retry only parse failures; a network/HTTP error should surface right away.
    if (retryOnParseError && error instanceof AiParseError) {
      return await attempt();
    }
    throw error;
  }
}
