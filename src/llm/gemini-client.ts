import { GoogleGenAI } from "@google/genai";
import { z } from "zod";
import type { CompiledPrompt, ModelClient, ModelConfig } from "./types";

/**
 * Gemini API client implementation using @google/genai
 */
export class GeminiClient implements ModelClient {
    private ai: GoogleGenAI;
    private modelName: string;
    private temperature: number;
    private maxTokens: number;

    constructor(config: ModelConfig) {
        this.ai = new GoogleGenAI({ apiKey: config.apiKey });
        this.modelName = config.model ?? "gemini-3-flash-preview";
        this.temperature = config.temperature ?? 0.7;
        this.maxTokens = config.maxTokens ?? 8192;
    }

    async generate<T>(prompt: CompiledPrompt, schema: z.ZodSchema<T>): Promise<T> {
        try {
            // Combine system and user prompts
            const fullPrompt = `${prompt.system}\n\n---\n\n${prompt.user}`;

            console.log("[Gemini] ========== RAW INPUT ==========");
            console.log("[Gemini] Model:", this.modelName);
            console.log("[Gemini] System Prompt:");
            console.log(prompt.system);
            console.log("[Gemini] User Prompt:");
            console.log(prompt.user);
            console.log("[Gemini] ================================");

            // Use responseMimeType only, without responseJsonSchema
            // Let the prompt control the JSON structure
            const response = await this.ai.models.generateContent({
                model: this.modelName,
                contents: fullPrompt,
                config: {
                    temperature: this.temperature,
                    maxOutputTokens: this.maxTokens,
                    responseMimeType: "application/json",
                },
            });

            // Debug: Log full response structure
            console.log("[Gemini] Response keys:", Object.keys(response));

            // Try multiple access patterns for text
            let text = response.text;

            // Fallback: access via candidates array if text is undefined
            if (!text && response.candidates && response.candidates.length > 0) {
                const candidate = response.candidates[0];
                console.log("[Gemini] Using fallback: candidates[0]");
                if (candidate.content?.parts && candidate.content.parts.length > 0) {
                    text = candidate.content.parts[0].text;
                }
            }

            console.log("[Gemini] ========== RAW RESPONSE ==========");
            console.log(text);
            console.log("[Gemini] ====================================");

            if (!text) {
                // Log more details for debugging
                console.error("[Gemini] Full response:", JSON.stringify(response, null, 2).substring(0, 1000));
                throw new Error("Empty response from Gemini API");
            }

            // Extract JSON from markdown if present
            // 1. Try to find markdown code block
            const jsonMatch = text.match(/```(?:json)?\s*([\s\S]*?)```/);
            let jsonString = jsonMatch ? jsonMatch[1] : text;

            // 2. Cleanup: Remove any trailing characters after the last brace/bracket if it looks like a valid end
            // This handles cases where the model appends text after the JSON without markdown blocks
            // Find the last closing brace or bracket
            const lastBrace = jsonString.lastIndexOf("}");
            const lastBracket = jsonString.lastIndexOf("]");

            // Determine which one is the actual end of the main object/array
            // If it's wrapped in an array [], lastBracket should be > lastBrace (usually)
            // But we might have [{...}, {...}]. 
            // We'll trust basic JSON.parse first, but if that fails, try to trim.

            let parsed;
            try {
                parsed = JSON.parse(jsonString);
            } catch (e) {
                console.warn("[Gemini] Direct JSON parse failed, attempting bracket-balanced extraction. Error:", e);

                // 括弧のバランスを考慮してJSONを抽出
                parsed = this.extractBalancedJson(jsonString);

                if (!parsed) {
                    console.error("[Gemini] Bracket-balanced extraction failed");
                    throw e; // 抽出失敗時は元のエラーをスロー
                }
                console.log("[Gemini] Bracket-balanced extraction successful");
            }

            console.log("[Gemini] Parsed type:", typeof parsed, Array.isArray(parsed) ? "(array)" : "");

            // If the result is an array, take the first element
            if (Array.isArray(parsed)) {
                console.log("[Gemini] Response is array-wrapped, extracting first element...");
                parsed = parsed[0];
            }

            // Validate with Zod
            const result = schema.safeParse(parsed);
            if (!result.success) {
                console.error("[Gemini] Zod validation failed:", result.error.issues);
                console.error("[Gemini] Parsed data keys:", Object.keys(parsed));
                throw result.error;
            }

            return result.data;
        } catch (error) {
            console.error("[Gemini] Generation error:", error);
            throw error;
        }
    }

    /**
     * Generate plain text with streaming
     */
    async generateTextStream(
        prompt: CompiledPrompt,
        onChunk: (chunk: string) => void
    ): Promise<string> {
        try {
            const fullPrompt = `${prompt.system}\n\n---\n\n${prompt.user}`;
            console.log("[Gemini] Streaming with model:", this.modelName);

            const response = await this.ai.models.generateContentStream({
                model: this.modelName,
                contents: fullPrompt,
                config: {
                    temperature: this.temperature,
                    maxOutputTokens: this.maxTokens,
                },
            });

            let fullText = "";
            for await (const chunk of response) {
                const text = chunk.text;
                if (text) {
                    fullText += text;
                    onChunk(text);
                }
            }

            console.log("[Gemini] Stream complete, total length:", fullText.length);
            return fullText;
        } catch (error) {
            console.error("[Gemini] Streaming error:", error);
            throw error;
        }
    }

    /**
     * 括弧のバランスを考慮してJSONを抽出
     * 文字列内の括弧はカウントしない
     */
    private extractBalancedJson(text: string): unknown | null {
        // 最初の { または [ を見つける
        const firstBrace = text.indexOf("{");
        const firstBracket = text.indexOf("[");

        let startChar: string;
        let endChar: string;
        let start: number;

        if (firstBrace === -1 && firstBracket === -1) {
            return null;
        } else if (firstBrace === -1) {
            start = firstBracket;
            startChar = "[";
            endChar = "]";
        } else if (firstBracket === -1) {
            start = firstBrace;
            startChar = "{";
            endChar = "}";
        } else {
            start = Math.min(firstBrace, firstBracket);
            startChar = text[start];
            endChar = startChar === "{" ? "}" : "]";
        }

        // 括弧のバランスを取ってエンドを見つける
        let depth = 0;
        let inString = false;
        let escapeNext = false;
        let end = -1;

        for (let i = start; i < text.length; i++) {
            const char = text[i];

            if (escapeNext) {
                escapeNext = false;
                continue;
            }

            if (char === "\\") {
                escapeNext = true;
                continue;
            }

            if (char === '"') {
                inString = !inString;
                continue;
            }

            if (inString) continue;

            if (char === startChar || (startChar === "{" && char === "{") || (startChar === "[" && char === "[")) {
                if (char === "{" || char === "[") depth++;
            }
            if (char === endChar || (endChar === "}" && char === "}") || (endChar === "]" && char === "]")) {
                if (char === "}" || char === "]") depth--;
            }

            // 最初の括弧の対になる括弧を見つけたら終了
            if (depth === 0) {
                end = i + 1;
                break;
            }
        }

        if (end === -1) {
            return null;
        }

        try {
            const extracted = text.substring(start, end);
            return JSON.parse(extracted);
        } catch {
            return null;
        }
    }
}

/**
 * Create a Gemini client with API key from environment
 */
export function createGeminiClient(config?: Partial<ModelConfig>): GeminiClient {
    const apiKey = config?.apiKey ?? process.env.GEMINI_API_KEY;
    if (!apiKey) {
        throw new Error("GEMINI_API_KEY is required");
    }
    return new GeminiClient({ ...config, apiKey });
}
