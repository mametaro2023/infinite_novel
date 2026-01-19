import type { ModelClient } from "@/llm/types";
import { getPromptLoader } from "@/prompts/prompt-loader";
import { Layer5OutputSchema, type Layer5Output, type Part, type Bible, type CharacterState, type PlotThread } from "./schemas";

/**
 * Layer 5: Writer - 本文執筆
 * 各パートの実際の文章を執筆
 */
export class Layer5Writer {
    private client: ModelClient;

    constructor(client: ModelClient) {
        this.client = client;
    }

    /**
     * パートの本文を執筆（従来の非ストリーミング版）
     */
    async generate(
        bible: Bible,
        chapterNumber: number,
        chapterTitle: string,
        part: Part,
        previousText: string,
        summaryContextJson: string,
        characterStates: CharacterState[] = [],
        plotThreads: PlotThread[] = [],
        userIntent?: string
    ): Promise<Layer5Output> {
        const prompt = await this.buildPrompt(
            bible, chapterNumber, chapterTitle, part,
            previousText, summaryContextJson, characterStates, plotThreads, userIntent
        );
        return await this.client.generate(prompt, Layer5OutputSchema);
    }

    /**
     * パートの本文を執筆（ストリーミング版）
     * @param onChunk テキストチャンクを受け取るコールバック
     * @returns 完成したテキスト
     */
    async generateStream(
        bible: Bible,
        chapterNumber: number,
        chapterTitle: string,
        part: Part,
        previousText: string,
        summaryContextJson: string,
        characterStates: CharacterState[] = [],
        plotThreads: PlotThread[] = [],
        onChunk?: (chunk: string) => void,
        userIntent?: string
    ): Promise<{ text: string }> {
        const prompt = await this.buildPrompt(
            bible, chapterNumber, chapterTitle, part,
            previousText, summaryContextJson, characterStates, plotThreads, userIntent
        );

        // ストリーミング対応のクライアントの場合
        if (this.client.generateTextStream && onChunk) {
            const text = await this.client.generateTextStream(prompt, onChunk);
            return { text };
        }

        // フォールバック: 非ストリーミング
        const result = await this.client.generate(prompt, Layer5OutputSchema);
        return { text: result.text };
    }

    /**
     * プロンプトを構築（共通処理）
     */
    private async buildPrompt(
        bible: Bible,
        chapterNumber: number,
        chapterTitle: string,
        part: Part,
        previousText: string,
        summaryContextJson: string,
        characterStates: CharacterState[],
        plotThreads: PlotThread[],
        userIntent?: string
    ) {
        const promptLoader = getPromptLoader();
        const context = JSON.parse(summaryContextJson || "{}");

        // キャラクター状態をフォーマット
        const formattedCharacterStates = characterStates.length > 0
            ? characterStates.map(c =>
                `- ${c.name}: ${c.currentState}（場所: ${c.location}、直前の行動: ${c.lastAction}）`
            ).join("\n")
            : "（まだ記録なし）";

        // 伏線リストをフォーマット（open/developingのみ表示、resolvedは除外）
        const openPlotThreads = plotThreads.filter(pt => pt.status !== "resolved");
        const formattedPlotThreads = openPlotThreads.length > 0
            ? openPlotThreads.map(pt => {
                const statusLabel = pt.status === "open" ? "未回収" : "進行中";
                return `- [${statusLabel}] ${pt.thread}（導入: ${pt.introducedAt}）`;
            }).join("\n")
            : "（現在追跡中の伏線はありません）";

        return await promptLoader.loadPrompt("layer5", {
            bible: JSON.stringify(bible, null, 2),
            chapterNumber,
            chapterTitle,
            partNumber: part.partNumber,
            focus: part.focus,
            content: part.content,
            targetWordCount: part.targetWordCount,
            previousText: previousText,

            // Context fields
            pastElementSummaries: context.pastElementSummaries || "なし",
            pastChapterSummaries: context.pastChapterSummaries || "なし",
            recentPartSummaries: context.recentPartSummaries || "なし",

            // Character states
            characterStates: formattedCharacterStates,

            // Plot threads
            plotThreads: formattedPlotThreads,

            // User intent
            userIntent: userIntent || "（特になし）",
        });
    }
}

