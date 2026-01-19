import type { ModelClient } from "@/llm/types";
import { getPromptLoader } from "@/prompts/prompt-loader";
import {
    Layer3OutputSchema,
    type Layer3Output,
    type Layer2Output,
    type Bible,
    type Section
} from "./schemas";

// セクション名の定義
export type SectionName = "introduction" | "development" | "turn" | "conclusion";

const SECTION_NAMES: Record<SectionName, string> = {
    introduction: "起（導入）",
    development: "承（展開）",
    turn: "転（転換）",
    conclusion: "結（結末）",
};

/**
 * Layer 3: Planner - 1セクション分の章構成
 * 起承転結それぞれ1回ずつ（計4回）呼び出す
 */
export class Layer3Planner {
    private client: ModelClient;

    constructor(client: ModelClient) {
        this.client = client;
    }

    /**
     * 1セクション分の章構成を生成
     * @param bible バイブル（不変設定）
     * @param sectionName 対象セクション（introduction/development/turn/conclusion）
     * @param section セクションの内容
     * @param theme 全体テーマ
     * @param previousSections これまでのセクションの章構成
     * @param startChapterNumber 開始章番号
     */
    async generateForSection(
        bible: Bible,
        sectionName: SectionName,
        section: Section,
        theme: string,
        previousSections: string,
        startChapterNumber: number,
        recentPartSummaries: string = "",
        lastChapterSummary: string = ""
    ): Promise<Layer3Output> {
        const promptLoader = getPromptLoader();
        const prompt = await promptLoader.loadPrompt("layer3", {
            bible: JSON.stringify(bible, null, 2),
            sectionName: SECTION_NAMES[sectionName],
            sectionContent: JSON.stringify(section, null, 2),
            theme,
            previousSections: previousSections || "（まだありません）",
            startChapterNumber,
            recentPartSummaries: recentPartSummaries || "（まだありません）",
            lastChapterSummary: lastChapterSummary || "（まだありません）",
        });

        return await this.client.generate(prompt, Layer3OutputSchema);
    }

    /**
     * 全セクションの章構成を一括生成（4回呼び出し）
     */
    async generateAll(layer2Output: Layer2Output): Promise<{
        allChapters: Layer3Output[];
        totalChapters: number;
    }> {
        const bible = layer2Output.bible;
        const sections: SectionName[] = ["introduction", "development", "turn", "conclusion"];
        const allChapters: Layer3Output[] = [];
        let currentChapterNumber = 1;
        let previousSectionsText = "";

        for (const sectionName of sections) {
            const section = layer2Output[sectionName];
            const result = await this.generateForSection(
                bible,
                sectionName,
                section,
                layer2Output.overallTheme,
                previousSectionsText,
                currentChapterNumber,
                "", // recentPartSummaries
                ""  // lastChapterSummary
            );

            allChapters.push(result);
            currentChapterNumber += result.chapters.length;

            // 次のセクションのために要約を追加
            previousSectionsText += `\n### ${SECTION_NAMES[sectionName]}\n`;
            previousSectionsText += result.chapters.map(ch =>
                `- 第${ch.chapterNumber}章「${ch.title}」: ${ch.milestone}`
            ).join("\n");
        }

        return {
            allChapters,
            totalChapters: currentChapterNumber - 1,
        };
    }
}
