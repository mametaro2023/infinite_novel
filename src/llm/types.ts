import { z } from "zod";

/**
 * Compiled prompt with system and user parts
 */
export interface CompiledPrompt {
  system: string;
  user: string;
}

/**
 * Callback for streaming text chunks
 */
export type StreamCallback = (chunk: string) => void;

/**
 * Model client interface for LLM abstraction
 * Allows easy switching between different LLM providers
 */
export interface ModelClient {
  /**
   * Generate structured output from the LLM
   * @param prompt The compiled prompt (system + user)
   * @param schema Zod schema for output validation
   * @returns Validated output matching the schema
   */
  generate<T>(prompt: CompiledPrompt, schema: z.ZodSchema<T>): Promise<T>;

  /**
   * Generate plain text with streaming
   * @param prompt The compiled prompt (system + user)
   * @param onChunk Callback for each text chunk
   * @returns Complete text after streaming finishes
   */
  generateTextStream?(prompt: CompiledPrompt, onChunk: StreamCallback): Promise<string>;
}

/**
 * Configuration for model client
 */
export interface ModelConfig {
  apiKey: string;
  model?: string;
  temperature?: number;
  maxTokens?: number;
}
