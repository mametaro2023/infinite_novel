import type { ModelClient, ModelConfig } from "./types";
import { GeminiClient } from "./gemini-client";
import { GrokClient } from "./grok-client";
import { GlmClient } from "./glm-client";

/**
 * Supported LLM providers
 */
export type LLMProvider = "gemini" | "grok" | "glm";

/**
 * Layer names for configuration
 */
export type LayerName = "L1" | "L2" | "L3" | "L4" | "L5" | "L6";

/**
 * Per-layer client configuration
 */
export interface LayerClientConfig {
    provider: LLMProvider;
    model?: string;
    temperature?: number;
    maxTokens?: number;
}

/**
 * Environment variable names for each layer
 * Format: LAYER_{N}_PROVIDER = "gemini" | "grok"
 *         LAYER_{N}_MODEL = model name (optional)
 */
const LAYER_ENV_VARS: Record<LayerName, { provider: string; model: string }> = {
    L1: { provider: "LAYER_1_PROVIDER", model: "LAYER_1_MODEL" },
    L2: { provider: "LAYER_2_PROVIDER", model: "LAYER_2_MODEL" },
    L3: { provider: "LAYER_3_PROVIDER", model: "LAYER_3_MODEL" },
    L4: { provider: "LAYER_4_PROVIDER", model: "LAYER_4_MODEL" },
    L5: { provider: "LAYER_5_PROVIDER", model: "LAYER_5_MODEL" },
    L6: { provider: "LAYER_6_PROVIDER", model: "LAYER_6_MODEL" },
};

/**
 * Default models for each provider
 */
const DEFAULT_MODELS: Record<LLMProvider, string> = {
    gemini: "gemini-3-flash-preview",
    grok: "grok-4-1-fast-reasoning",
    glm: "glm-4.7",
};

/**
 * Get the provider for a layer from environment variables
 */
function getLayerProvider(layer: LayerName): LLMProvider {
    const envVar = LAYER_ENV_VARS[layer].provider;
    const value = process.env[envVar]?.toLowerCase();

    if (value === "grok") {
        return "grok";
    }
    if (value === "glm") {
        return "glm";
    }
    // Default to gemini
    return "gemini";
}

/**
 * Get the model for a layer from environment variables
 */
function getLayerModel(layer: LayerName, provider: LLMProvider): string | undefined {
    const envVar = LAYER_ENV_VARS[layer].model;
    const value = process.env[envVar];

    if (value) {
        return value;
    }
    // Use default model for the provider
    return DEFAULT_MODELS[provider];
}

/**
 * Create a ModelClient for a specific layer based on environment configuration
 */
export function createClientForLayer(layer: LayerName, overrides?: Partial<LayerClientConfig>): ModelClient {
    const provider = overrides?.provider ?? getLayerProvider(layer);
    const model = overrides?.model ?? getLayerModel(layer, provider);

    console.log(`[ClientFactory] Creating ${provider} client for ${layer} with model: ${model}`);

    const config: ModelConfig = {
        apiKey: "", // Will be set by individual client factories
        model,
        temperature: overrides?.temperature,
        maxTokens: overrides?.maxTokens,
    };

    switch (provider) {
        case "grok": {
            const apiKey = process.env.GROK_API_KEY;
            if (!apiKey) {
                throw new Error("GROK_API_KEY is required for Grok provider");
            }
            return new GrokClient({ ...config, apiKey });
        }
        case "glm": {
            const apiKey = process.env.GLM_API_KEY;
            if (!apiKey) {
                throw new Error("GLM_API_KEY is required for GLM provider");
            }
            return new GlmClient({ ...config, apiKey });
        }
        case "gemini":
        default: {
            const apiKey = process.env.GEMINI_API_KEY;
            if (!apiKey) {
                throw new Error("GEMINI_API_KEY is required for Gemini provider");
            }
            return new GeminiClient({ ...config, apiKey });
        }
    }
}

/**
 * Create clients for all layers based on environment configuration
 */
export function createAllLayerClients(): Record<LayerName, ModelClient> {
    return {
        L1: createClientForLayer("L1"),
        L2: createClientForLayer("L2"),
        L3: createClientForLayer("L3"),
        L4: createClientForLayer("L4"),
        L5: createClientForLayer("L5"),
        L6: createClientForLayer("L6"),
    };
}

/**
 * Get configuration summary for logging
 */
export function getConfigurationSummary(): string {
    const layers: LayerName[] = ["L1", "L2", "L3", "L4", "L5", "L6"];
    const lines = layers.map(layer => {
        const provider = getLayerProvider(layer);
        const model = getLayerModel(layer, provider);
        return `  ${layer}: ${provider} (${model})`;
    });
    return "Layer Configuration:\n" + lines.join("\n");
}
