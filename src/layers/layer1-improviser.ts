import fs from "fs/promises";
import path from "path";
import type { ModelClient } from "@/llm/types";
import { getPromptLoader } from "@/prompts/prompt-loader";
import { Layer1OutputSchema, type Layer1Output } from "./schemas";
import { getGenreById, getRandomGenre, type Genre } from "@/config/genres";
import { getSupabase } from "@/db/supabase";

/**
 * Layer 1: Improviser - 冒頭生成
 * データベースからランダムに状況を選び、物語の冒頭500文字を生成
 */
export class Layer1Improviser {
    private client: ModelClient;
    private hookFilePath: string;

    constructor(client: ModelClient, hookFilePath?: string) {
        this.client = client;
        this.hookFilePath = hookFilePath ?? path.join(process.cwd(), "hook.txt");
    }

    /**
     * データベースからランダムに1つのフックを取得
     * DBにフックがない場合はファイルからフォールバック
     */
    async selectRandomHook(): Promise<string> {
        try {
            // データベースからアクティブなフックを取得
            const supabase = getSupabase();
            const { data: hooks, error } = await supabase
                .from("hooks")
                .select("text")
                .eq("is_active", true);

            if (error) {
                console.warn("[Layer1] Database error, falling back to file:", error.message);
                return this.selectRandomHookFromFile();
            }

            if (!hooks || hooks.length === 0) {
                console.warn("[Layer1] No hooks in database, falling back to file");
                return this.selectRandomHookFromFile();
            }

            // ランダムに1つ選択
            const randomIndex = Math.floor(Math.random() * hooks.length);
            return hooks[randomIndex].text;
        } catch (err) {
            console.warn("[Layer1] Failed to fetch from database, falling back to file:", err);
            return this.selectRandomHookFromFile();
        }
    }

    /**
     * hook.txtからランダムに1つの状況を選択（フォールバック用）
     */
    private async selectRandomHookFromFile(): Promise<string> {
        const content = await fs.readFile(this.hookFilePath, "utf-8");
        const hooks = content
            .split("\n")
            .map((line) => line.trim())
            .filter((line) => line.length > 0);

        if (hooks.length === 0) {
            throw new Error("No hooks found in hook.txt");
        }

        const randomIndex = Math.floor(Math.random() * hooks.length);
        return hooks[randomIndex];
    }

    /**
     * ジャンルを解決（IDから取得、未指定ならランダム）
     */
    private resolveGenre(genreId?: string): Genre {
        if (genreId) {
            const genre = getGenreById(genreId);
            if (genre) return genre;
        }
        return getRandomGenre();
    }

    /**
     * 冒頭を生成（従来の非ストリーミング版）
     */
    async generate(
        hook?: string,
        userIntent?: string,
        genreId?: string
    ): Promise<Layer1Output & { hook: string; genreId: string }> {
        const selectedHook = hook ?? (await this.selectRandomHook());
        const genre = this.resolveGenre(genreId);

        const promptLoader = getPromptLoader();
        const prompt = await promptLoader.loadPrompt("layer1", {
            hook: selectedHook,
            genre: genre.description,
            userIntent: userIntent || "（特になし）",
        });

        const result = await this.client.generate(prompt, Layer1OutputSchema);

        return {
            ...result,
            hook: selectedHook,
            genreId: genre.id,
        };
    }

    /**
     * 冒頭を生成（ストリーミング版）
     * @param hook 状況設定（未指定の場合はランダム選択）
     * @param onChunk テキストチャンクを受け取るコールバック
     * @param userIntent ユーザーの希望
     * @param genreId ジャンルID（未指定の場合はランダム）
     * @returns 完成した冒頭テキストとhook
     */
    async generateStream(
        hook?: string,
        onChunk?: (chunk: string) => void,
        userIntent?: string,
        genreId?: string
    ): Promise<{ opening: string; hook: string; genreId: string }> {
        const selectedHook = hook ?? (await this.selectRandomHook());
        const genre = this.resolveGenre(genreId);

        const promptLoader = getPromptLoader();
        const prompt = await promptLoader.loadPrompt("layer1", {
            hook: selectedHook,
            genre: genre.description,
            userIntent: userIntent || "（特になし）",
        });

        // ストリーミング対応のクライアントの場合
        if (this.client.generateTextStream && onChunk) {
            const opening = await this.client.generateTextStream(prompt, onChunk);
            return { opening, hook: selectedHook, genreId: genre.id };
        }

        // フォールバック: 非ストリーミング
        const result = await this.client.generate(prompt, Layer1OutputSchema);
        return { opening: result.opening, hook: selectedHook, genreId: genre.id };
    }
}
