import type { ModelClient } from "@/llm/types";
import { getPromptLoader } from "@/prompts/prompt-loader";
import { Layer6OutputSchema, type Layer6Output, type Bible, type PlotThread } from "./schemas";

/**
 * Layer 6: Summarizer - 要約担当
 * 第五層が生成した文章を要約し、章や要素（起承転結）の区切りでそれらの要約も作成する
 * キャラクターの現在状態と伏線も追跡する
 */
export class Layer6Summarizer {
    private client: ModelClient;

    constructor(client: ModelClient) {
        this.client = client;
    }

    /**
     * パートの要約を作成
     * @param targetText 生成された本文
     * @param partNumber パート番号 (1-4)
     * @param currentChapterTitle 章タイトル
     * @param previousPartSummaries 同じ章の過去パートの要約リスト (M=4の時に使用)
     * @param previousChapterSummaries 同じ要素の過去章の要約リスト (要素終了時に使用)
     * @param isElementEnd 要素（起承転結）の終わりかどうか
     * @param bible バイブル（キャラクター情報取得用）
     * @param existingPlotThreads 既存の伏線リスト（更新用）
     */
    async summarize(
        targetText: string,
        partNumber: number,
        currentChapterTitle: string,
        previousPartSummaries: string[] = [],
        previousChapterSummaries: string[] = [],
        isElementEnd: boolean = false,
        bible?: Bible,
        existingPlotThreads: PlotThread[] = []
    ): Promise<Layer6Output> {
        const promptLoader = getPromptLoader();

        // バイブルからキャラクター名リストを取得
        const mainCharacters = bible?.mainCharacters
            ? bible.mainCharacters.map(c => `- ${c.name}（${c.role}）`).join("\n")
            : "（バイブル未設定）";

        // 既存の伏線リストをフォーマット
        const formattedPlotThreads = existingPlotThreads.length > 0
            ? existingPlotThreads.map(pt => {
                const resolved = pt.resolvedAt ? `、回収: ${pt.resolvedAt}` : "";
                return `- [${pt.status}] ${pt.thread}（導入: ${pt.introducedAt}${resolved}）`;
            }).join("\n")
            : "（まだ伏線はありません）";

        const prompt = await promptLoader.loadPrompt("layer6", {
            targetText,
            partNumber,
            currentChapterTitle,
            previousPartSummaries: JSON.stringify(previousPartSummaries),
            previousChapterSummaries: JSON.stringify(previousChapterSummaries),
            isChapterEnd: partNumber === 4,
            isElementEnd,
            mainCharacters,
            existingPlotThreads: formattedPlotThreads,
        });

        return await this.client.generate(prompt, Layer6OutputSchema);
    }
}

