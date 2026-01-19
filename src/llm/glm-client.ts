import OpenAI from "openai";
import { z } from "zod";
import type { CompiledPrompt, ModelClient, ModelConfig } from "./types";

/**
 * GLM API client implementation using OpenAI SDK
 * Uses Z.AI API endpoint with OpenAI-compatible interface
 * Note: GLM uses json_object response format instead of structured output
 */
export class GlmClient implements ModelClient {
    private client: OpenAI;
    private modelName: string;
    private temperature: number;
    private maxTokens: number;

    constructor(config: ModelConfig) {
        this.client = new OpenAI({
            apiKey: config.apiKey,
            baseURL: "https://api.z.ai/api/paas/v4/",
        });
        this.modelName = config.model ?? "glm-4.7";
        this.temperature = config.temperature ?? 1;
        this.maxTokens = config.maxTokens ?? 8192;
    }

    async generate<T>(prompt: CompiledPrompt, schema: z.ZodSchema<T>): Promise<T> {
        try {
            console.log("[GLM] ========== RAW INPUT ==========");
            console.log("[GLM] Model:", this.modelName);
            console.log("[GLM] System Prompt:");
            console.log(prompt.system);
            console.log("[GLM] User Prompt:");
            console.log(prompt.user);
            console.log("[GLM] ================================");

            // GLM uses json_object format, so we need to instruct in the prompt
            // and parse manually with Zod validation
            const systemPromptWithJsonInstruction = `${prompt.system}

IMPORTANT: You MUST respond with valid JSON only. Do not include any text before or after the JSON object.`;

            const completion = await this.client.chat.completions.create({
                model: this.modelName,
                messages: [
                    { role: "system", content: systemPromptWithJsonInstruction },
                    { role: "user", content: prompt.user },
                ],
                response_format: { type: "json_object" },
                temperature: this.temperature,
                max_tokens: this.maxTokens,
            });

            const content = completion.choices[0]?.message?.content;
            console.log("[GLM] ========== RAW RESPONSE ==========");
            console.log(content);
            console.log("[GLM] ====================================");

            if (!content) {
                throw new Error("Empty response from GLM API");
            }

            // Parse JSON and validate with Zod
            return this.parseFromContent(content, schema);
        } catch (error) {
            console.error("[GLM] Generation error:", error);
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
            console.log("[GLM] Streaming with model:", this.modelName);

            const stream = await this.client.chat.completions.create({
                model: this.modelName,
                messages: [
                    { role: "system", content: prompt.system },
                    { role: "user", content: prompt.user },
                ],
                temperature: this.temperature,
                max_tokens: this.maxTokens,
                stream: true,
            });

            let fullText = "";
            for await (const chunk of stream) {
                const text = chunk.choices[0]?.delta?.content;
                if (text) {
                    fullText += text;
                    onChunk(text);
                }
            }

            console.log("[GLM] Stream complete, total length:", fullText.length);
            return fullText;
        } catch (error) {
            console.error("[GLM] Streaming error:", error);
            throw error;
        }
    }

    /**
     * Fallback parser for when structured output fails
     */
    private parseFromContent<T>(content: string, schema: z.ZodSchema<T>): T {
        // Extract JSON from markdown if present
        const jsonMatch = content.match(/```(?:json)?\s*([\s\S]*?)```/);
        let jsonString = jsonMatch ? jsonMatch[1] : content;

        // Try to parse
        let parsed;
        try {
            parsed = JSON.parse(jsonString);
        } catch (e) {
            console.warn("[GLM] Direct JSON parse failed, attempting bracket-balanced extraction");
            parsed = this.extractBalancedJson(jsonString);
            if (!parsed) {
                throw e;
            }
        }

        // If the result is an array, take the first element
        if (Array.isArray(parsed)) {
            parsed = parsed[0];
        }

        // Validate with Zod
        const result = schema.safeParse(parsed);
        if (!result.success) {
            console.error("[GLM] Zod validation failed:", result.error.issues);
            throw result.error;
        }

        return result.data;
    }

    /**
     * Extract balanced JSON from text (considering string escaping)
     */
    private extractBalancedJson(text: string): unknown | null {
        const firstBrace = text.indexOf("{");
        const firstBracket = text.indexOf("[");

        let startChar: string;
        let start: number;

        if (firstBrace === -1 && firstBracket === -1) {
            return null;
        } else if (firstBrace === -1) {
            start = firstBracket;
            startChar = "[";
        } else if (firstBracket === -1) {
            start = firstBrace;
            startChar = "{";
        } else {
            start = Math.min(firstBrace, firstBracket);
            startChar = text[start];
        }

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

            if (char === "{" || char === "[") {
                depth++;
            }
            if (char === "}" || char === "]") {
                depth--;
            }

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
 * Create a GLM client with API key from environment
 */
export function createGlmClient(config?: Partial<ModelConfig>): GlmClient {
    const apiKey = config?.apiKey ?? process.env.GLM_API_KEY;
    if (!apiKey) {
        throw new Error("GLM_API_KEY is required");
    }
    return new GlmClient({ ...config, apiKey });
}
