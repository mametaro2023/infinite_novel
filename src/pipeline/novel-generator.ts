import type { ModelClient } from "@/llm/types";
import { createClientForLayer, getConfigurationSummary, type LayerName } from "@/llm";
import {
    Layer1Improviser,
    Layer2Architect,
    Layer3Planner,
    Layer4Outliner,
    Layer5Writer,
    Layer6Summarizer,
    type Layer1Output,
    type Layer2Output,
    type Layer3Output,
    type Layer4Output,
    type Layer5Output,
    type Layer6Output,
    type Chapter,
    type Bible,
    type SectionName,
    type CharacterState,
    type PlotThread,
} from "@/layers";

// 生成フェーズ
export type GenerationPhase =
    | "opening"       // L1完了、冒頭表示中
    | "first_continue" // L2-L5初回実行待ち
    | "writing"       // L5実行中
    | "completed";    // 完了

// セクション順序
const SECTION_ORDER: SectionName[] = ["introduction", "development", "turn", "conclusion"];

/**
 * レイヤーごとのクライアント設定
 */
export interface LayerClients {
    L1?: ModelClient;
    L2?: ModelClient;
    L3?: ModelClient;
    L4?: ModelClient;
    L5?: ModelClient;
    L6?: ModelClient;
}

/**
 * 小説の状態（永続化対象）
 */
export interface NovelState {
    // 基本情報
    id?: string;
    hook: string;
    genreId?: string; // 選択されたジャンルID
    userIntent?: string; // ユーザーが望む物語の方向性（自由記述）
    createdAt: string;

    // 生成フェーズ
    phase: GenerationPhase;

    // L1出力
    layer1?: Layer1Output;
    opening?: string;

    // L2出力（1回のみ）
    layer2?: Layer2Output;
    bible?: Bible;

    // L3出力（起承転結ごと）
    sectionPlans: Partial<Record<SectionName, Layer3Output>>;
    currentSectionIndex: number; // 0-3

    // 全章リスト
    allChapters: Chapter[];
    currentChapterIndex: number;

    // L4出力（章ごと）
    chapterOutlines: Record<number, Layer4Output>;
    currentPartIndex: number; // 0-3

    // L5出力
    writtenParts: Layer5Output[];

    // L6出力 (履歴)
    summaries: Layer6Output[];

    // キャラクター状態（最新）
    latestCharacterStates: CharacterState[];

    // 伏線リスト（最新）
    plotThreads: PlotThread[];

    // 生成済みテキスト
    generatedText: string;
}

/**
 * 進行状況コールバック
 */
export type ProgressCallback = (message: string) => void;

/**
 * 遅延生成対応の小説生成パイプライン
 */
export class NovelGenerator {
    private layer1: Layer1Improviser;
    private layer2: Layer2Architect;
    private layer3: Layer3Planner;
    private layer4: Layer4Outliner;
    private layer5: Layer5Writer;
    private layer6: Layer6Summarizer;

    /**
     * コンストラクタ
     * @param clients レイヤーごとのクライアント設定（未指定の場合は環境変数から自動設定）
     */
    constructor(clients?: LayerClients) {
        console.log("[NovelGenerator] Initializing with configuration:");
        console.log(getConfigurationSummary());

        // 各レイヤー用のクライアントを取得（指定がなければ環境変数から）
        const l1Client = clients?.L1 ?? createClientForLayer("L1");
        const l2Client = clients?.L2 ?? createClientForLayer("L2");
        const l3Client = clients?.L3 ?? createClientForLayer("L3");
        const l4Client = clients?.L4 ?? createClientForLayer("L4");
        const l5Client = clients?.L5 ?? createClientForLayer("L5");
        const l6Client = clients?.L6 ?? createClientForLayer("L6");

        this.layer1 = new Layer1Improviser(l1Client);
        this.layer2 = new Layer2Architect(l2Client);
        this.layer3 = new Layer3Planner(l3Client);
        this.layer4 = new Layer4Outliner(l4Client);
        this.layer5 = new Layer5Writer(l5Client);
        this.layer6 = new Layer6Summarizer(l6Client);
    }

    /**
     * 初期化: L1のみ実行（冒頭生成）
     * @param hook 状況設定（未指定の場合はランダム選択）
     * @param onProgress 進行状況コールバック
     * @param userIntent ユーザーの希望
     * @param genreId 選択されたジャンルID
     */
    async initializeOpening(
        hook?: string,
        onProgress?: ProgressCallback,
        userIntent?: string,
        genreId?: string
    ): Promise<NovelState> {
        onProgress?.("冒頭を生成中...");

        const layer1Result = await this.layer1.generate(hook, userIntent, genreId);

        const state: NovelState = {
            hook: layer1Result.hook,
            genreId: layer1Result.genreId,
            userIntent: userIntent,
            createdAt: new Date().toISOString(),
            phase: "opening",
            layer1: layer1Result,
            opening: layer1Result.opening,
            sectionPlans: {},
            currentSectionIndex: 0,
            allChapters: [],
            currentChapterIndex: 0,
            chapterOutlines: {},
            currentPartIndex: 0,
            writtenParts: [],
            summaries: [],
            latestCharacterStates: [],
            plotThreads: [],
            generatedText: layer1Result.opening,
        };

        onProgress?.("冒頭生成完了！");
        return state;
    }

    /**
     * 続きを生成（ボタンが押されるたびに呼ばれる）
     */
    async continueGeneration(
        state: NovelState,
        onProgress?: ProgressCallback,
        skipSummarization: boolean = false
    ): Promise<{ state: NovelState; newText: string; isCompleted: boolean; pendingTasks: Promise<Layer6Output | void>[] }> {

        // フェーズに応じた処理
        switch (state.phase) {
            case "opening":
                // 初回continue: L2→L3→L4→L5
                return await this.executeFirstContinue(state, onProgress, skipSummarization);

            case "writing":
                // 通常continue: L5（必要に応じてL3, L4も）
                return await this.executeWritingContinue(state, onProgress, skipSummarization);

            case "completed":
                return { state, newText: "", isCompleted: true, pendingTasks: [] };

            default:
                throw new Error(`Unknown phase: ${state.phase}`);
        }
    }

    /**
     * 初回continue: L2→L3(起)→L4→L5実行
     * 注意: L1の冒頭が第1章パート1として扱われるため、L5はパート2から開始
     */
    private async executeFirstContinue(
        state: NovelState,
        onProgress?: ProgressCallback,
        skipSummarization: boolean = false
    ): Promise<{ state: NovelState; newText: string; isCompleted: boolean; pendingTasks: Promise<Layer6Output | void>[] }> {

        // L2: バイブル + 起承転結構成
        onProgress?.("物語構成とバイブルを作成中...");
        const layer2Result = await this.layer2.generate(state.layer1!, state.userIntent, state.genreId);
        state.layer2 = layer2Result;
        state.bible = layer2Result.bible;

        // L3: 起の章構成
        onProgress?.("第一部（起）の章構成を作成中...");
        const currentSection = SECTION_ORDER[0];
        const layer3Result = await this.layer3.generateForSection(
            state.bible,
            currentSection,
            layer2Result[currentSection],
            layer2Result.overallTheme,
            `【すでに執筆済みの冒頭】\n${state.opening}`, // previousSections: pass opening text for context
            1,  // startChapterNumber
            "", // recentPartSummaries (initial)
            ""  // lastChapterSummary (initial)
        );
        state.sectionPlans[currentSection] = layer3Result;
        state.allChapters = [...layer3Result.chapters];

        // L4: 第1章のパート分割（パート1はL1の冒頭として確定済み）
        const firstChapter = state.allChapters[0];
        onProgress?.(`第${firstChapter.chapterNumber}章のパート構成を作成中...`);
        const layer4Result = await this.layer4.generate(
            state.bible,
            firstChapter,
            "{}", // summaryContextJson
            "",
            true, // isFirstChapter
            state.opening! // openingText
        );
        state.chapterOutlines[firstChapter.chapterNumber] = layer4Result;

        // L1の冒頭 = 第1章パート1 として記録
        // L6要約はバックグラウンドで作成する（Part 2生成を高速化するため）
        onProgress?.("冒頭の要約をバックグラウンドで開始...");

        const openingAsPart1: Layer5Output = {
            chapterNumber: 1,
            partNumber: 1,
            text: state.opening!,
            actualWordCount: state.opening!.length,
            narrativeSummary: "", // 後で埋まる
        };
        state.writtenParts.push(openingAsPart1);

        // Part 1要約の非同期タスク
        let part1SummaryPromise: Promise<Layer6Output | void> = Promise.resolve();

        if (!skipSummarization) {
            part1SummaryPromise = (async () => {
                const summary = await this.layer6.summarize(
                    state.opening!,
                    1,
                    firstChapter.title,
                    [],
                    [],
                    false
                );
                // 要約リストに追加（時系列順序に注意：Part 2生成中に完了するはずなので先頭に来る）
                state.summaries.push(summary);

                // Part 1のnarrativeSummaryを更新
                // executeFirstContinue内なので、writtenParts[0]がPart 1であることは確実
                if (state.writtenParts[0]) {
                    state.writtenParts[0].narrativeSummary = summary.partSummary;
                }
                return summary;
            })();
        }

        // L5: 第1章パート2執筆（パート1はL1の冒頭として既に完了）
        const secondPart = layer4Result.parts[1]; // パート2
        onProgress?.(`第${firstChapter.chapterNumber}章パート2を執筆中...`);

        // パート2用の要約コンテキスト
        // 「直前4パート」として、要約の代わりに冒頭の生テキストを渡す（高速化＆高コンテキスト）
        const layer5Result = await this.layer5.generate(
            state.bible,
            firstChapter.chapterNumber,
            firstChapter.title,
            secondPart,
            state.opening!, // L1冒頭 = パート1の全文をそのままコンテキストとして渡す
            JSON.stringify({
                recentPartSummaries: state.opening!, // Raw text of Part 1
                pastChaptersSummary: "",
                currentElementSummary: ""
            }),
            state.latestCharacterStates, // キャラクター状態を渡す
            state.plotThreads, // 伏線リストを渡す
            state.userIntent // ユーザーの希望を渡す
        );
        state.writtenParts.push(layer5Result);
        state.generatedText += "\n\n" + layer5Result.text;
        state.currentPartIndex = 2; // 次はパート3
        state.phase = "writing";

        // L6実行 (非同期的に実行 - 背景で処理される)
        let l6Promise: Promise<void> = Promise.resolve();

        if (!skipSummarization) {
            onProgress?.("要約生成をバックグラウンドで開始...");
            l6Promise = this.executeLayer6(
                state,
                layer5Result.text,
                2,
                firstChapter.title,
                false // isElementEnd (パート2なので)
            );
        }

        return {
            state,
            newText: layer5Result.text,
            isCompleted: false,
            pendingTasks: [part1SummaryPromise, l6Promise],
        };
    }

    /**
     * 通常continue: L5実行（必要に応じてL3, L4も）
     */
    private async executeWritingContinue(
        state: NovelState,
        onProgress?: ProgressCallback,
        skipSummarization: boolean = false
    ): Promise<{ state: NovelState; newText: string; isCompleted: boolean; pendingTasks: Promise<Layer6Output | void>[] }> {

        if (!state.bible) {
            throw new Error("Bible not initialized");
        }

        // 現在の章
        let currentChapter = state.allChapters[state.currentChapterIndex];

        // 現在の章のパート数（未定なら4と仮定）
        const currentChapterOutline = state.chapterOutlines[currentChapter.chapterNumber];
        const currentChapterPartsCount = currentChapterOutline ? currentChapterOutline.parts.length : 4;

        // パート数が終わった？ → 次の章へ
        if (state.currentPartIndex >= currentChapterPartsCount) {
            state.currentChapterIndex++;
            state.currentPartIndex = 0;

            // 現在のセクションの章がすべて終わった？
            const currentSection = SECTION_ORDER[state.currentSectionIndex];
            const sectionPlan = state.sectionPlans[currentSection];
            const sectionChapterCount = sectionPlan?.chapters.length ?? 0;

            // セクション内での章インデックスを計算
            const chaptersBeforeCurrentSection = this.getChaptersBeforeSection(state, state.currentSectionIndex);
            const sectionLocalChapterIndex = state.currentChapterIndex - chaptersBeforeCurrentSection;

            if (sectionLocalChapterIndex >= sectionChapterCount) {
                // セクション終了 → 次のセクションへ
                state.currentSectionIndex++;

                if (state.currentSectionIndex >= 4) {
                    // 全セクション完了
                    state.phase = "completed";
                    return { state, newText: "", isCompleted: true, pendingTasks: [] };
                }

                // L3: 次のセクションの章構成
                const nextSection = SECTION_ORDER[state.currentSectionIndex];
                onProgress?.(`${this.getSectionName(nextSection)}の章構成を作成中...`);

                const previousSectionsText = this.buildPreviousSectionsText(state);

                // 直前4パートのあらすじ
                const recentPartSummaries = state.summaries
                    .slice(-4)
                    .map(s => s.partSummary)
                    .join("\n\n");

                // 直前の章(Last 1 Chapter)の要約
                // summariesからchapterSummaryを持つ最後のものを探す
                const lastChapterSummaryObj = [...state.summaries].reverse().find(s => s.chapterSummary);
                const lastChapterSummary = lastChapterSummaryObj?.chapterSummary || "（まだありません）";

                const layer3Result = await this.layer3.generateForSection(
                    state.bible,
                    nextSection,
                    state.layer2![nextSection],
                    state.layer2!.overallTheme,
                    previousSectionsText,
                    state.allChapters.length + 1,
                    recentPartSummaries,
                    lastChapterSummary
                );
                state.sectionPlans[nextSection] = layer3Result;
                state.allChapters = [...state.allChapters, ...layer3Result.chapters];
            }

            // 次の章
            currentChapter = state.allChapters[state.currentChapterIndex];

            // L4: 新しい章のパート分割
            if (!state.chapterOutlines[currentChapter.chapterNumber]) {
                onProgress?.(`第${currentChapter.chapterNumber}章のパート構成を作成中...`);
                // L4用のコンテキストを作成
                // TODO: L4の引数を修正する必要がある
                const previousContext = this.buildL4Context(state);

                const layer4Result = await this.layer4.generate(
                    state.bible,
                    currentChapter,
                    previousContext,
                    "" // storyProgress? replaced by summary context
                );
                state.chapterOutlines[currentChapter.chapterNumber] = layer4Result;
            }
        }

        // L5: 現在のパートを執筆
        const chapterOutline = state.chapterOutlines[currentChapter.chapterNumber];
        const currentPart = chapterOutline.parts[state.currentPartIndex];

        onProgress?.(`第${currentChapter.chapterNumber}章パート${state.currentPartIndex + 1}を執筆中...`);

        // L5用コンテキスト
        const l5Context = this.buildL5Context(state, currentChapter.chapterNumber);

        const layer5Result = await this.layer5.generate(
            state.bible,
            currentChapter.chapterNumber,
            currentChapter.title,
            currentPart,
            state.writtenParts[state.writtenParts.length - 1].text, // 直前のパートの全文を渡す（スライスなし）
            JSON.stringify(l5Context), // storyStateに詰め込む
            state.latestCharacterStates, // キャラクター状態を渡す
            state.plotThreads, // 伏線リストを渡す
            state.userIntent // ユーザーの希望を渡す
        );

        state.writtenParts.push(layer5Result);
        state.generatedText += "\n\n" + layer5Result.text;
        state.currentPartIndex++;

        let l6Promise: Promise<void> = Promise.resolve();

        if (!skipSummarization) {
            // L6実行 (非同期)
            onProgress?.("要約生成をバックグラウンドで開始...");

            // 要素(Section)の終わりかどうか判定
            // 要素(Section)の終わりかどうか判定
            const currentSectionStartIdx = this.getChaptersBeforeSection(state, state.currentSectionIndex);
            const currentSection = SECTION_ORDER[state.currentSectionIndex];
            const sectionPlan = state.sectionPlans[currentSection];
            const isLastChapterInSection = state.currentChapterIndex === currentSectionStartIdx + (sectionPlan?.chapters.length || 0) - 1;

            // この章のパート数
            const thisChapterPartsCount = state.chapterOutlines[currentChapter.chapterNumber]?.parts.length || 4;
            const isElementEnd = isLastChapterInSection && state.currentPartIndex >= thisChapterPartsCount;
            // state.currentPartIndex was just incremented.
            const partNumberJustWritten = state.currentPartIndex;

            l6Promise = this.executeLayer6(
                state,
                layer5Result.text,
                partNumberJustWritten,
                currentChapter.title,
                isElementEnd && partNumberJustWritten === thisChapterPartsCount
            );
        }

        // 完了チェック
        const finalChapter = state.allChapters[state.allChapters.length - 1];
        const finalChapterPartsCount = state.chapterOutlines[finalChapter?.chapterNumber]?.parts.length || 4;

        const isCompleted =
            state.currentSectionIndex >= 3 &&
            state.currentChapterIndex >= state.allChapters.length - 1 &&
            state.currentPartIndex >= finalChapterPartsCount;

        if (isCompleted) {
            state.phase = "completed";
        }

        return {
            state,
            newText: layer5Result.text,
            isCompleted,
            pendingTasks: [l6Promise],
        };
    }

    /**
     * L6を実行してstateに記録
     */
    private async executeLayer6(
        state: NovelState,
        newText: string,
        partNumber: number,
        chapterTitle: string,
        isElementEnd: boolean
    ): Promise<void> {
        // 同じ章の過去パートの要約を集める
        // summariesから、最新の summarize が持つ partNumber を見て判断する、あるいは単純に直近のものを取る
        // ここでは summaries 配列を後ろから見て、現在の章のパート要約を集める
        // ただし、summariesにはパート毎にpushされているはず

        // 直近 (partNumber - 1) 個を取り出す?
        // 正確には、この章のパート1~(M-1)の要約が必要
        const currentChapterSummaries = state.summaries.slice(-(partNumber - 1)).map(s => s.partSummary);

        // 同じ要素の過去章の要約
        // これは chapterSummary があるものをフィルタリングする必要がある
        // 今回は簡易的に、summaries全体から chapterSummary があるものを抽出して利用する
        // (厳密には現在の要素内のものだけにすべきだが、文脈としては多いほうがいいか、あるいは要素またぎは除外するか)
        // inputとしては「第N章の...」なので、過去の全章で良いかもしれない
        const pastChapterSummaries = state.summaries
            .filter(s => s.chapterSummary)
            .map(s => s.chapterSummary!);

        const output = await this.layer6.summarize(
            newText,
            partNumber,
            chapterTitle,
            currentChapterSummaries,
            pastChapterSummaries,
            isElementEnd,
            state.bible,  // バイブルを渡してキャラクター情報を取得
            state.plotThreads // 既存の伏線リストを渡す
        );
        state.summaries.push(output);

        // キャラクター状態を更新（L6が返した場合）
        if (output.characterStates && output.characterStates.length > 0) {
            state.latestCharacterStates = output.characterStates;
        }

        // 伏線リストを更新（L6が返した場合）
        if (output.plotThreads && output.plotThreads.length > 0) {
            state.plotThreads = output.plotThreads;
        }

        // 最新のwrittenPartにsummaryを反映（オプション）
        const lastWritten = state.writtenParts[state.writtenParts.length - 1];
        if (lastWritten) {
            lastWritten.narrativeSummary = output.partSummary;
        }
    }

    /**
     * L5用のコンテキスト構築
     */
    private buildL5Context(state: NovelState, currentChapterNumber: number): any {
        /*
          第五層では，
          1. 現在の要素までのあらすじ (prior elements summary? or current element so far?)
             -> "現在の要素までのあらすじ" usually means "Synopsis up to the current element" or "Synopsis of the current element so far".
             Prompt says: "第1章～第N-1章までそれぞれの章のあらすじ" (Summaries of Ch 1 to N-1)
             And "第N章のパート1～パートM-1までのあらすじ" (Summaries of Ch N, Part 1 to M-1)
          
          Request:
          "第五層では，現在の要素までのあらすじ，第1章～第N-1章までそれぞれの章のあらすじ，第N章のパート1～パートM-1までのあらすじを渡す．"
          
          So:
          1. Summary of previous elements (if any). (Note: L6 produces elementSummary)
          2. Summaries of previous chapters (1 to N-1).
          3. Summaries of previous parts in current chapter.
        */

        const pastElementSummaries = state.summaries
            .filter(s => s.elementSummary)
            .map(s => s.elementSummary!)
            .join("\n\n");

        const pastChapterSummaries = state.summaries
            .filter(s => s.chapterSummary)
            // Filter out chapters from current chapter number (if we have summaries for them? No, we only have past)
            // Ideally we count how many chapter summaries we have.
            .map(s => s.chapterSummary!)
            .join("\n\n");

        // Recent part summaries (Last 4 parts)
        // 最新の4つのパート要約を取得（章をまたぐ）
        // state.summaries has the history of Layer 6 outputs.
        const recentPartSummaries = state.summaries
            .slice(-4) // Take last 4
            .map(s => s.partSummary)
            .join("\n\n");

        return {
            pastElementSummaries,
            pastChapterSummaries,
            recentPartSummaries // Renamed from currentChapterPartSummaries
        };
    }

    /**
     * L4用のコンテキスト構築
     */
    private buildL4Context(state: NovelState): string {
        /*
        第四層では，現在の要素までのあらすじ，第1章～第N-1章までそれぞれの章のあらすじを渡す．
        */
        const pastElementSummaries = state.summaries
            .filter(s => s.elementSummary)
            .map(s => s.elementSummary!)
            .join("\n\n");

        const pastChapterSummaries = state.summaries
            .filter(s => s.chapterSummary)
            .map(s => s.chapterSummary!)
            .join("\n\n");

        const recentPartSummaries = state.summaries
            .slice(-4)
            .map(s => s.partSummary)
            .join("\n\n");

        return JSON.stringify({
            pastElementSummaries,
            pastChapterSummaries,
            recentPartSummaries
        });
    }

    /**
     * セクション名を取得
     */
    private getSectionName(section: SectionName): string {
        const names: Record<SectionName, string> = {
            introduction: "第一部（起）",
            development: "第二部（承）",
            turn: "第三部（転）",
            conclusion: "第四部（結）",
        };
        return names[section];
    }

    /**
     * 指定セクションより前の章数を取得
     */
    private getChaptersBeforeSection(state: NovelState, sectionIndex: number): number {
        let count = 0;
        for (let i = 0; i < sectionIndex; i++) {
            const section = SECTION_ORDER[i];
            const plan = state.sectionPlans[section];
            if (plan) {
                count += plan.chapters.length;
            }
        }
        return count;
    }

    /**
     * これまでのセクションの要約テキストを作成
     * (L3用: 第三層では，現在の要素までのあらすじを渡す．)
     */
    private buildPreviousSectionsText(state: NovelState): string {
        // Using L6 element summaries effectively
        return state.summaries
            .filter(s => s.elementSummary)
            .map(s => s.elementSummary!)
            .join("\n\n");
    }

    /**
     * 進捗を取得
     */
    getProgress(state: NovelState): {
        totalParts: number;
        completedParts: number;
        percentage: number;
        currentSection: string;
        currentChapter: number;
        currentPart: number;
    } {
        const totalChapters = state.allChapters.length || 1;


        // 合計パート数を計算（アウトラインがあるものはその数、ないものは仮に4とする）
        let totalParts = 0;
        for (const chap of state.allChapters) {
            const outline = state.chapterOutlines[chap.chapterNumber];
            totalParts += outline ? outline.parts.length : 4;
        }

        const completedParts = state.writtenParts.length;

        return {
            totalParts,
            completedParts,
            percentage: totalParts > 0 ? Math.round((completedParts / totalParts) * 100) : 0,
            currentSection: this.getSectionName(SECTION_ORDER[state.currentSectionIndex]),
            currentChapter: state.currentChapterIndex + 1,
            currentPart: state.currentPartIndex + 1,
        };
    }
    /**
     * 直前のパート生成を取り消す (Regenerate用)
     */
    undoLastPart(state: NovelState): void {
        if (state.writtenParts.length === 0) return;

        // 最後のパートを取得して削除
        const lastPart = state.writtenParts.pop();
        if (!lastPart) return;

        // 生成済みテキストから削除
        // 通常は "\n\n" + text で追加されている
        const textToRemove = "\n\n" + lastPart.text;
        if (state.generatedText.endsWith(textToRemove)) {
            state.generatedText = state.generatedText.slice(0, -textToRemove.length);
        } else if (state.generatedText.endsWith(lastPart.text)) {
            // 冒頭など
            state.generatedText = state.generatedText.slice(0, -lastPart.text.length);
        }

        // インデックスとフェーズの巻き戻し
        if (state.currentPartIndex > 0) {
            state.currentPartIndex--;
        } else {
            // パートインデックスが0の場合、前の章のパート4終了直後だったことを意味する
            // (currentChapterIndexは既にインクリメントされている)
            if (state.currentChapterIndex > 0) {
                state.currentChapterIndex--;
                // セクションの境界チェック
                // 現在の章インデックスが、現在のセクションの開始位置より前になった場合、セクションも戻す
                const chaptersBeforeSection = this.getChaptersBeforeSection(state, state.currentSectionIndex);
                if (state.currentChapterIndex < chaptersBeforeSection) {
                    state.currentSectionIndex--;
                }

                // 戻った先の章のパート数に合わせてインデックスを調整
                const prevChapterNum = state.allChapters[state.currentChapterIndex].chapterNumber;
                const prevApps = state.chapterOutlines[prevChapterNum]?.parts.length || 4;
                state.currentPartIndex = prevApps - 1;
            }
        }

        // 完了状態の解除
        if (state.phase === "completed") {
            state.phase = "writing";
        }

        // もし要約が既に存在する場合 (同期的に追加された場合や、DB同期後)、削除する
        // 最新の要約がこのパートのものであれば削除
        // summariesは時系列順なので、末尾をチェック
        const lastSummary = state.summaries[state.summaries.length - 1];
        if (lastSummary) {
            // Note: Layer6Output doesn't strictly store chapter/part numbers to verify, 
            // but we can assume the last summary corresponds to the last action if synchronized.
            // However, with background tasks, we might have fewer summaries than parts.
            // So we blindly pop?
            // Ideally we count how many summaries we have. 
            // If summaries.length >= writtenParts.length (before pop), then we pop.
            // But since we just popped writtenParts, if summaries.length > writtenParts.length, we pop.
            if (state.summaries.length > state.writtenParts.length) {
                state.summaries.pop();
            }
        }
    }

    /**
     * 最新のパートの要約のみを実行する（続きの生成はしない）
     * 2段階生成プロセス（Write -> Summarize）用
     */
    async summarizeLatestPart(state: NovelState): Promise<NovelState> {
        if (state.writtenParts.length === 0) return state;

        const lastPart = state.writtenParts[state.writtenParts.length - 1];
        const chapter = state.allChapters.find(c => c.chapterNumber === lastPart.chapterNumber);

        if (!chapter) {
            throw new Error(`Chapter ${lastPart.chapterNumber} not found`);
        }

        // 特別対応: 第1章パート2の場合、パート1（冒頭）の要約も必要
        if (lastPart.chapterNumber === 1 && lastPart.partNumber === 2) {
            const part1SummaryExists = state.summaries.some(s =>
                // 簡易チェック
                s.partSummary.includes("冒頭") || state.summaries.length > 0
            );

            // 本当はstrictにチェックしたいが、summariesが空なら確実にPart 1要約が必要
            if (state.summaries.length === 0) {
                const p1Summary = await this.layer6.summarize(
                    state.opening!,
                    1,
                    chapter.title,
                    [],
                    [],
                    false
                );
                state.summaries.push(p1Summary);
                if (state.writtenParts[0]) {
                    state.writtenParts[0].narrativeSummary = p1Summary.partSummary;
                }
            }
        }

        // 要素(Section)の終わりかどうか判定
        const currentSectionStartIdx = this.getChaptersBeforeSection(state, state.currentSectionIndex);
        const currentSection = SECTION_ORDER[state.currentSectionIndex];
        const sectionPlan = state.sectionPlans[currentSection];
        // currentChapterIndexは既にインクリメントされて次の章を指している可能性があるため、
        // lastPartのchapterNumberと一致するものをallChaptersから探して、そのindexと比較すべきだが、
        // 簡易的に lastPart.chapterNumber で判定

        // セクション内の最後の章の番号
        const lastChapterNumberInSection = this.getAllChaptersInSection(state, state.currentSectionIndex).pop()?.chapterNumber;
        const isLastChapterInSection = lastPart.chapterNumber === lastChapterNumberInSection;

        // この章のパート数
        const chapterForSummary = state.allChapters.find(c => c.chapterNumber === lastPart.chapterNumber);
        const partsCount = state.chapterOutlines[chapterForSummary?.chapterNumber || 0]?.parts.length || 4;

        const isElementEnd = isLastChapterInSection && lastPart.partNumber === partsCount;

        await this.executeLayer6(
            state,
            lastPart.text,
            lastPart.partNumber,
            chapter.title,
            isElementEnd
        );

        return state;
    }

    private getAllChaptersInSection(state: NovelState, sectionIndex: number): Chapter[] {
        const section = SECTION_ORDER[sectionIndex];
        return state.sectionPlans[section]?.chapters || [];
    }
}

/**
 * シリアライズ
 */
export function serializeNovelState(state: NovelState): object {
    return { ...state };
}

/**
 * デシリアライズ
 */
export function deserializeNovelState(json: Record<string, unknown>): NovelState {
    return json as unknown as NovelState;
}
