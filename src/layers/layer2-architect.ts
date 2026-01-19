import type { ModelClient } from "@/llm/types";
import { getPromptLoader } from "@/prompts/prompt-loader";
import { Layer2OutputSchema, type Layer2Output, type Layer1Output } from "./schemas";
import { getGenreById } from "@/config/genres";

/**
 * Layer 2: Architect - 起承転結の構成を逆算
 * Layer1の冒頭から物語全体の構成を設計
 */
export class Layer2Architect {
    private client: ModelClient;

    constructor(client: ModelClient) {
        this.client = client;
    }

    /**
     * 冒頭から起承転結を逆算
     * @param layer1Output Layer1の出力
     * @param userIntent ユーザーの希望
     * @param genreId 選択されたジャンルID
     */
    async generate(
        layer1Output: Layer1Output,
        userIntent?: string,
        genreId?: string
    ): Promise<Layer2Output> {
        // ジャンルの特徴説明を取得
        const genre = genreId ? getGenreById(genreId) : undefined;
        const genreDescription = genre?.description || "（特に指定なし）";

        const promptLoader = getPromptLoader();
        const prompt = await promptLoader.loadPrompt("layer2", {
            opening: layer1Output.opening,
            genre: genre?.label || "（未設定）",
            mood: layer1Output.mood,
            mainCharacter: layer1Output.mainCharacter,
            genreDescription: genreDescription,
            userIntent: userIntent || "（特になし）",
        });

        return await this.client.generate(prompt, Layer2OutputSchema);
    }
}
