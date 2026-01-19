import fs from "fs/promises";
import path from "path";
import Handlebars from "handlebars";
import type { CompiledPrompt } from "@/llm/types";

/**
 * Load and compile prompts from the prompts directory
 */
export class PromptLoader {
    private promptsDir: string;

    constructor(promptsDir?: string) {
        this.promptsDir = promptsDir ?? path.join(process.cwd(), "prompts");
    }

    /**
     * Load a prompt for a specific layer
     * @param layerName Name of the layer (e.g., "layer1", "layer2")
     * @param variables Template variables to inject
     * @returns Compiled prompt with system and user parts
     */
    async loadPrompt(
        layerName: string,
        variables: Record<string, unknown> = {}
    ): Promise<CompiledPrompt> {
        const layerDir = path.join(this.promptsDir, layerName);

        const systemPath = path.join(layerDir, "system.md");
        const userPath = path.join(layerDir, "user.md");

        const [systemTemplate, userTemplate] = await Promise.all([
            fs.readFile(systemPath, "utf-8"),
            fs.readFile(userPath, "utf-8"),
        ]);

        const systemCompiler = Handlebars.compile(systemTemplate);
        const userCompiler = Handlebars.compile(userTemplate);

        return {
            system: systemCompiler(variables),
            user: userCompiler(variables),
        };
    }
}

/**
 * Singleton prompt loader instance
 */
let promptLoaderInstance: PromptLoader | null = null;

export function getPromptLoader(): PromptLoader {
    if (!promptLoaderInstance) {
        promptLoaderInstance = new PromptLoader();
    }
    return promptLoaderInstance;
}
