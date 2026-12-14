import { GoogleGenAI } from "@google/genai";
import { Injectable, Logger } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import {
  DEFAULT_GEMINI_FALLBACK_MODEL,
  DEFAULT_GEMINI_MODEL,
  GEMINI_CANDIDATE_COUNT,
  GEMINI_TIMEOUT_MS,
  MAX_REASON_LENGTH,
} from "./recommendations.constants";
import type { UserTastePromptItem, WorkerTasteContext } from "./recommendations.repository";

export interface GeminiCandidatePick {
  title: string;
  releaseYear: number | null;
  reason: string;
}

export interface GeminiRecommendationBatch {
  model: string;
  candidates: GeminiCandidatePick[];
}

export class GeminiConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "GeminiConfigError";
  }
}

export class GeminiGenerationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "GeminiGenerationError";
  }
}

const RECOMMENDATION_RESPONSE_SCHEMA = {
  type: "object",
  properties: {
    recommendations: {
      type: "array",
      items: {
        type: "object",
        properties: {
          title: {
            type: "string",
            description: "Official English theatrical title of a real feature film",
          },
          releaseYear: {
            type: "integer",
            description: "Four digit theatrical release year",
          },
          reason: {
            type: "string",
            description:
              "One concise sentence (under 180 characters) explaining why this film fits the user's specific taste",
          },
        },
        required: ["title", "releaseYear", "reason"],
      },
    },
  },
  required: ["recommendations"],
};

const SYSTEM_INSTRUCTION = [
  "You are an editorial film curator for Reel, a movie recommendation app.",
  `Return exactly ${GEMINI_CANDIDATE_COUNT} distinct, real feature films tailored to the user's taste profile.`,
  "Never recommend any film listed in the exclusion list, never invent fictional films, and never repeat a title.",
  "Write each reason as one crisp, warm editorial sentence (no spoilers, no bullet points, under 180 characters) referencing specific qualities or films the user enjoyed or avoided.",
  "Mix well known favorites with rewarding discoveries across eras and countries when appropriate.",
].join(" ");

@Injectable()
export class GeminiRecommendationsService {
  private readonly logger = new Logger(GeminiRecommendationsService.name);
  private client: GoogleGenAI | null = null;

  constructor(private readonly configService: ConfigService) {}

  private getClient(): GoogleGenAI {
    if (this.client) {
      return this.client;
    }
    const apiKey = this.configService.get<string>("GEMINI_API_KEY")?.trim();
    if (!apiKey) {
      throw new GeminiConfigError("GEMINI_API_KEY is not configured");
    }
    this.client = new GoogleGenAI({ apiKey });
    return this.client;
  }

  getModelName(): string {
    return this.configService.get<string>("GEMINI_MODEL")?.trim() || DEFAULT_GEMINI_MODEL;
  }

  getFallbackModelName(): string {
    return (
      this.configService.get<string>("GEMINI_FALLBACK_MODEL")?.trim() ||
      DEFAULT_GEMINI_FALLBACK_MODEL
    );
  }

  private async callModel(client: GoogleGenAI, model: string, prompt: string, timeoutMs: number) {
    return client.interactions.create(
      {
        model,
        system_instruction: SYSTEM_INSTRUCTION,
        input: prompt,
        store: false,
        stream: false,
        response_format: {
          type: "text",
          mime_type: "application/json",
          schema: RECOMMENDATION_RESPONSE_SCHEMA,
        },
      },
      { timeout: timeoutMs, maxRetries: 0 },
    );
  }

  async generateCandidates(taste: WorkerTasteContext): Promise<GeminiRecommendationBatch> {
    const client = this.getClient();
    const primaryModel = this.getModelName();
    const fallbackModel = this.getFallbackModelName();
    const prompt = buildTastePrompt(taste);
    const hasFallback = Boolean(fallbackModel && fallbackModel !== primaryModel);

    let usedModel = primaryModel;
    let interaction: Awaited<ReturnType<GeminiRecommendationsService["callModel"]>>;
    try {
      interaction = await this.callModel(
        client,
        primaryModel,
        prompt,
        hasFallback ? 12_000 : GEMINI_TIMEOUT_MS,
      );
    } catch (primaryError) {
      const status =
        typeof primaryError === "object" && primaryError !== null && "status" in primaryError
          ? Number((primaryError as { status: unknown }).status)
          : undefined;
      const msg = primaryError instanceof Error ? primaryError.message : String(primaryError);
      const isTransientDemand = status === 503 || status === 429 || /timed out|timeout/i.test(msg);

      if (isTransientDemand && hasFallback) {
        this.logger.warn(
          `Primary Gemini model (${primaryModel}) unavailable (${status ?? "timeout"}), falling back to ${fallbackModel}: ${msg}`,
        );
        usedModel = fallbackModel;
        try {
          interaction = await this.callModel(client, fallbackModel, prompt, GEMINI_TIMEOUT_MS);
        } catch (fallbackError) {
          const fallbackMsg =
            fallbackError instanceof Error ? fallbackError.message : String(fallbackError);
          this.logger.warn(`Fallback Gemini model (${fallbackModel}) failed: ${fallbackMsg}`);
          throw new GeminiGenerationError(`Gemini request failed: ${fallbackMsg}`);
        }
      } else {
        this.logger.warn(`Gemini interactions.create failed (${primaryModel}): ${msg}`);
        throw new GeminiGenerationError(`Gemini request failed: ${msg}`);
      }
    }

    if (interaction.status !== "completed") {
      throw new GeminiGenerationError(`Gemini interaction ended with status ${interaction.status}`);
    }

    const rawText = extractOutputText(interaction);
    if (!rawText) {
      throw new GeminiGenerationError("Gemini returned empty output_text");
    }

    let parsed: unknown;
    try {
      parsed = JSON.parse(rawText);
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error);
      throw new GeminiGenerationError(`Failed to parse Gemini JSON output: ${msg}`);
    }

    const rawList =
      typeof parsed === "object" &&
      parsed !== null &&
      "recommendations" in parsed &&
      Array.isArray((parsed as { recommendations: unknown }).recommendations)
        ? (parsed as { recommendations: unknown[] }).recommendations
        : [];

    const candidates: GeminiCandidatePick[] = [];
    for (const entry of rawList) {
      if (typeof entry !== "object" || entry === null) {
        continue;
      }
      const rec = entry as Record<string, unknown>;
      const title = typeof rec.title === "string" ? rec.title.trim() : "";
      const rawYear =
        typeof rec.releaseYear === "number" && Number.isInteger(rec.releaseYear)
          ? rec.releaseYear
          : null;
      const releaseYear = rawYear && rawYear >= 1888 && rawYear <= 2100 ? rawYear : null;
      const reason = sanitizeReason(typeof rec.reason === "string" ? rec.reason : "");

      if (!title || !reason) {
        continue;
      }
      candidates.push({ title, releaseYear, reason });
    }

    return { model: usedModel, candidates };
  }
}

function extractOutputText(interaction: unknown): string | null {
  if (typeof interaction !== "object" || interaction === null) {
    return null;
  }
  const obj = interaction as {
    output_text?: string | null;
    outputs?: Array<{ type?: string; text?: string }>;
  };
  if (typeof obj.output_text === "string" && obj.output_text.trim().length > 0) {
    return obj.output_text.trim();
  }
  if (Array.isArray(obj.outputs)) {
    const textParts = obj.outputs
      .filter((o) => o.type === "text" && typeof o.text === "string")
      .map((o) => o.text ?? "");
    const joined = textParts.join("").trim();
    if (joined.length > 0) {
      return joined;
    }
  }
  return null;
}

function sanitizeReason(raw: string): string {
  const singleParagraph = raw.replace(/\s+/g, " ").trim();
  if (!singleParagraph) {
    return "";
  }
  if (singleParagraph.length <= MAX_REASON_LENGTH) {
    return singleParagraph;
  }
  return `${singleParagraph.slice(0, MAX_REASON_LENGTH - 1).trimEnd()}…`;
}

function formatPromptLine(item: UserTastePromptItem): string {
  const yearPart = item.releaseYear ? ` (${item.releaseYear})` : "";
  const genrePart = item.genres.length > 0 ? ` [${item.genres.slice(0, 3).join(", ")}]` : "";
  const dirPart = item.directors.length > 0 ? ` dir. ${item.directors[0]}` : "";
  const ratingPart = item.ratingLabel ? ` rated ${item.ratingLabel}` : "";
  return `- ${item.title}${yearPart}${genrePart}${dirPart}${ratingPart}`;
}

function buildTastePrompt(taste: WorkerTasteContext): string {
  const sections: string[] = [];

  if (taste.liked.length > 0) {
    sections.push(`Films the user liked:\n${taste.liked.map(formatPromptLine).join("\n")}`);
  } else {
    sections.push(
      "Films the user liked: None yet (the user only marked dislikes so far; recommend acclaimed films that steer clear of the disliked styles below).",
    );
  }

  if (taste.disliked.length > 0) {
    sections.push(`Films the user disliked:\n${taste.disliked.map(formatPromptLine).join("\n")}`);
  }

  if (taste.dismissed.length > 0) {
    sections.push(
      `Dismissed as not interested, avoid similar picks:\n${taste.dismissed.map(formatPromptLine).join("\n")}`,
    );
  }

  if (taste.excludedTitles.length > 0) {
    sections.push(
      `Already seen, skipped, or dismissed (DO NOT recommend any of these):\n${taste.excludedTitles.join("; ")}`,
    );
  }

  sections.push(
    `Recommend ${GEMINI_CANDIDATE_COUNT} distinct real feature films not in the exclusion list, with a tailored one sentence reason for each.`,
  );

  return sections.join("\n\n");
}
