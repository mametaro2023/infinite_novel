import OpenAI from "openai";
import { zodResponseFormat } from "openai/helpers/zod";
import { z } from "zod";
import type { CompiledPrompt, ModelClient, ModelConfig } from "./types";

/**
 * Grok API client implementation using OpenAI SDK
 * Uses x.ai API endpoint with OpenAI-compatible interface
 */
export class GrokClient implements ModelClient {
    private client: OpenAI;
    private modelName: string;
    private temperature: number;
    private maxTokens: number;

    constructor(config: ModelConfig) {
        this.client = new OpenAI({
            apiKey: config.apiKey,
            baseURL: "https://api.x.ai/v1",
        });
        this.modelName = config.model ?? "grok-4-1-fast-reasoning";
        this.temperature = config.temperature ?? 1;
        this.maxTokens = config.maxTokens ?? 8192;
    }

    async generate<T>(prompt: CompiledPrompt, schema: z.ZodSchema<T>): Promise<T> {
        try {
            console.log("[Grok] ========== RAW INPUT ==========");
            console.log("[Grok] Model:", this.modelName);
            console.log("[Grok] System Prompt:");
            console.log(prompt.system);
            console.log("[Grok] User Prompt:");
            console.log(prompt.user);
            console.log("[Grok] ================================");

            // Generate a unique schema name from timestamp
            const schemaName = `response_${Date.now()}`;

            const completion = await this.client.chat.completions.parse({
                model: this.modelName,
                messages: [
                    { role: "system", content: prompt.system },
                    { role: "user", content: prompt.user },
                ],
                response_format: zodResponseFormat(schema, schemaName),
                temperature: this.temperature,
                max_tokens: this.maxTokens,
            });

            const parsed = completion.choices[0]?.message?.parsed;
            const rawContent = completion.choices[0]?.message?.content;
            console.log("[Grok] ========== RAW RESPONSE ==========");
            console.log(rawContent || JSON.stringify(parsed, null, 2));
            console.log("[Grok] ====================================");

            if (!parsed) {
                // Fallback: try to parse from content if parsed is null
                const content = completion.choices[0]?.message?.content;
                if (content) {
                    console.log("[Grok] Attempting fallback parse from content");
                    return this.parseFromContent(content, schema);
                }
                throw new Error("Empty response from Grok API");
            }

            return parsed as T;
        } catch (error) {
            console.error("[Grok] Generation error:", error);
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
            console.log("[Grok] Streaming with model:", this.modelName);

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

            console.log("[Grok] Stream complete, total length:", fullText.length);
            return fullText;
        } catch (error) {
            console.error("[Grok] Streaming error:", error);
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
            console.warn("[Grok] Direct JSON parse failed, attempting bracket-balanced extraction");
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
            console.error("[Grok] Zod validation failed:", result.error.issues);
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
 * Create a Grok client with API key from environment
 */
export function createGrokClient(config?: Partial<ModelConfig>): GrokClient {
    const apiKey = config?.apiKey ?? process.env.GROK_API_KEY;
    if (!apiKey) {
        throw new Error("GROK_API_KEY is required");
    }
    return new GrokClient({ ...config, apiKey });
}
