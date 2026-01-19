import type { ModelClient } from "@/llm/types";
import { getPromptLoader } from "@/prompts/prompt-loader";
import { Layer4OutputSchema, type Layer4Output, type Chapter, type Bible } from "./schemas";

/**
 * Layer 4: Outliner - 各章を3〜5パートに分割
 * 各章の詳細なアウトラインを作成
 */
export class Layer4Outliner {
    private client: ModelClient;

    constructor(client: ModelClient) {
        this.client = client;
    }

    /**
     * 1章を適切なパート数に分割
     * @param bible バイブル（不変設定）
     * @param chapter 対象の章
     * @param previousContext 前章の状況
     * @param storyProgress 物語の進行状況
     * @param isFirstChapter 第1章かどうか（L1の冒頭がパート1として使われる）
     * @param openingText L1の冒頭テキスト（第1章の場合のみ）
     */
    async generate(
        bible: Bible,
        chapter: Chapter,
        summaryContextJson: string,
        _unused: string,
        isFirstChapter: boolean = false,
        openingText: string = ""
    ): Promise<Layer4Output> {
        const promptLoader = getPromptLoader();
        const context = JSON.parse(summaryContextJson || "{}");

        const prompt = await promptLoader.loadPrompt("layer4", {
            bible: JSON.stringify(bible, null, 2),
            chapterNumber: chapter.chapterNumber,
            chapterTitle: chapter.title,
            chapterSummary: chapter.summary,
            milestone: chapter.milestone,
            keyEvents: chapter.keyEvents,

            // New context fields
            pastElementSummaries: context.pastElementSummaries || "なし",
            pastChapterSummaries: context.pastChapterSummaries || "なし",
            recentPartSummaries: context.recentPartSummaries || "なし",

            isFirstChapter,
            openingText: isFirstChapter ? openingText.slice(-1500) : "", // 最後の1500文字
        });

        const result = await this.client.generate(prompt, Layer4OutputSchema);

        // 第1章の場合、パート1をL1の冒頭で強制的に上書き
        // これによりLLMが新しい内容を創作しても無視される
        if (isFirstChapter && result.parts.length >= 1) {
            result.parts[0] = {
                partNumber: 1,
                focus: "冒頭（L1で生成済み）",
                content: "※このパートはL1で生成された冒頭テキストが使用されます。L5はパート2から執筆を開始します。",
                targetWordCount: openingText.length,
            };
        }

        return result;
    }
}

