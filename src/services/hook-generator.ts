import { z } from "zod";
import { createClientForLayer } from "@/llm/client-factory";
import { getPromptLoader } from "@/prompts/prompt-loader";
import { getSupabase } from "@/db/supabase";

// 生成されるHookのスキーマ
const GeneratedHooksSchema = z.object({
    hooks: z.array(z.object({
        text: z.string().describe("フックのテキスト"),
        category: z.string().describe("カテゴリ"),
    })).describe("生成されたフックのリスト"),
});

export class HookGenerator {
    /**
     * 新しいHookを生成してDBに保存する
     * @param count 生成する数（デフォルト3）
     */
    async generateAndSaveHooks(count: number = 3): Promise<{ generated: number; hooks: any[] }> {
        const supabase = getSupabase();

        // 1. 直近のHookを取得（重複回避のコンテキスト用）
        // 最新10件程度を取得してプロンプトに含める
        const { data: existingHooksData } = await supabase
            .from("hooks")
            .select("text")
            .order("created_at", { ascending: false })
            .limit(10);

        const existingHooksText = existingHooksData
            ?.map((h) => `- ${h.text}`)
            .join("\n") || "（なし）";

        // 2. プロンプトの準備
        const loader = getPromptLoader();
        // loadPromptは { system: string, user: string } を返す
        const promptParts = await loader.loadPrompt("hook-generator", {
            existingHooks: existingHooksText,
        });

        // 3. LLM実行
        // L1 (Improviser) と同じ設定を使用する
        const client = createClientForLayer("L1");

        // ModelClient.generate は prompt (CompiledPrompt | string) を受け取る
        // CompiledPrompt型として渡すのが正しい
        const generatedData = await client.generate(promptParts, GeneratedHooksSchema);

        // 4. DB保存
        if (!generatedData.hooks || generatedData.hooks.length === 0) {
            return { generated: 0, hooks: [] };
        }

        const hooksToInsert = generatedData.hooks.map((h) => ({
            text: h.text,
            category: h.category,
            is_active: true,
        }));

        const { data: insertedHooks, error } = await supabase
            .from("hooks")
            .insert(hooksToInsert)
            .select();

        if (error) {
            throw new Error(`Failed to insert hooks: ${error.message}`);
        }

        return {
            generated: insertedHooks?.length || 0,
            hooks: insertedHooks || [],
        };
    }
}
