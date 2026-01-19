import { z } from "zod";

// ===========================================
// Layer 1: Improviser - 冒頭生成
// ===========================================
export const Layer1OutputSchema = z.object({
    opening: z.string().describe("物語の冒頭部分（約500文字）"),
    mood: z.string().describe("物語の雰囲気"),
    mainCharacter: z.string().describe("主人公の簡単な描写"),
});

export type Layer1Output = z.infer<typeof Layer1OutputSchema>;

// ===========================================
// Layer 2: Architect - 起承転結の構成 + バイブル
// ===========================================

// バイブル: 物語全体で不変の設定資料
export const BibleSchema = z.object({
    title: z.string().describe("物語のタイトル"),
    worldSetting: z.string().describe("舞台・世界観の説明"),
    timePeriod: z.string().describe("時代設定"),
    mainCharacters: z.array(z.object({
        name: z.string().describe("名前（フルネーム）"),
        role: z.string().describe("役割（主人公/ヒロイン/ライバル/親友/敵役など）"),
        personality: z.string().describe("性格（具体的な特徴を2-3点）"),
        speechPattern: z.object({
            firstPerson: z.string().describe("一人称（俺/私/僕/あたし等）"),
            speechStyle: z.string().describe("話し方の特徴（敬語/タメ口/方言等）"),
            quirks: z.string().optional().describe("口癖やよく使うフレーズ"),
        }).describe("話し方パターン"),
        appearance: z.string().optional().describe("外見の特徴"),
        background: z.string().optional().describe("過去・背景設定"),
    })).min(3).describe("主要キャラクター（最低3人：主人公・ヒロイン・サブキャラ）"),
    rules: z.array(z.string()).describe("世界の基本ルール・制約"),
    gameSystem: z.object({
        coreMechanic: z.string().describe("物語の核となるシステム/仕組みの説明"),
        resources: z.string().optional().describe("ポイントや資源がある場合、その説明"),
        penalties: z.string().optional().describe("ルール違反時のペナルティ"),
    }).optional().describe("ゲーム的要素がある場合のシステム詳細"),
    tone: z.string().describe("物語のトーン・文体"),
    themes: z.array(z.string()).describe("テーマ"),
});

export type Bible = z.infer<typeof BibleSchema>;

// 起承転結の1セクション
export const SectionSchema = z.object({
    summary: z.string().describe("セクションの概要"),
    keyElements: z.array(z.string()).describe("重要要素"),
    goal: z.string().describe("このセクションで達成すべきこと"),
});

export const Layer2OutputSchema = z.object({
    bible: BibleSchema.describe("物語全体で不変のバイブル"),
    introduction: SectionSchema.describe("起（導入）"),
    development: SectionSchema.describe("承（展開）"),
    turn: SectionSchema.describe("転（転換）"),
    conclusion: SectionSchema.describe("結（結末）"),
    overallTheme: z.string().describe("物語全体のテーマ"),
});

export type Layer2Output = z.infer<typeof Layer2OutputSchema>;
export type Section = z.infer<typeof SectionSchema>;

// ===========================================
// Layer 3: Planner - 1セクション分の章構成
// 起承転結それぞれ1回ずつ（計4回）呼び出される
// ===========================================
export const ChapterSchema = z.object({
    chapterNumber: z.number().describe("章番号"),
    title: z.string().describe("章タイトル"),
    summary: z.string().describe("章の概要"),
    milestone: z.string().describe("この章で達成すべきマイルストーン"),
    keyEvents: z.array(z.string()).describe("章の主要イベント"),
    estimatedWordCount: z.number().describe("想定文字数"),
});

// 1セクション分の章構成（起/承/転/結のどれか1つ）
export const Layer3OutputSchema = z.object({
    section: z.enum(["introduction", "development", "turn", "conclusion"]).describe("対象セクション"),
    chapterCount: z.number().describe("このセクションの章数"),
    chapters: z.array(ChapterSchema).describe("各章の詳細"),
});

export type Layer3Output = z.infer<typeof Layer3OutputSchema>;
export type Chapter = z.infer<typeof ChapterSchema>;

// ===========================================
// Layer 4: Outliner - 各章4パート分割
// ===========================================
export const PartSchema = z.object({
    partNumber: z.number().min(1).max(6).describe("パート番号（1-6）"),
    focus: z.string().describe("このパートの焦点"),
    content: z.string().describe("このパートで書くべき内容の詳細"),
    targetWordCount: z.number().describe("目標文字数"),
});

export const Layer4OutputSchema = z.object({
    chapterNumber: z.number().describe("対象章番号"),
    chapterTitle: z.string().describe("章タイトル"),
    parts: z.array(PartSchema).min(3).max(6).describe("3〜6つのパート"),
});

export type Layer4Output = z.infer<typeof Layer4OutputSchema>;
export type Part = z.infer<typeof PartSchema>;

// ===========================================
// Layer 5: Writer - 本文執筆
// ===========================================
export const Layer5OutputSchema = z.object({
    chapterNumber: z.number().describe("章番号"),
    partNumber: z.number().describe("パート番号"),
    text: z.string().describe("執筆した本文"),
    actualWordCount: z.number().describe("実際の文字数"),
    narrativeSummary: z.string().describe("このパートで起きたことの要約"),
});

export type Layer5Output = z.infer<typeof Layer5OutputSchema>;

// ===========================================
// Layer 6: Recorder - 進行管理・矛盾チェック
// ===========================================
export const CharacterStateSchema = z.object({
    name: z.string().describe("キャラクター名"),
    currentState: z.string().describe("現在の状態"),
    lastAction: z.string().describe("最後の行動"),
    location: z.string().describe("現在地"),
});

export const PlotThreadSchema = z.object({
    thread: z.string().describe("伏線・プロットスレッド"),
    status: z.enum(["open", "developing", "resolved"]).describe("状態"),
    introducedAt: z.string().describe("導入された場所（例：第1章パート2）"),
    resolvedAt: z.string().nullable().optional().describe("回収された場所（resolvedの時のみ）"),
});

export const Layer6OutputSchema = z.object({
    partSummary: z.string().describe("このパートの要約（あらすじ）"),
    chapterSummary: z.string().nullable().optional().describe("章全体の要約（パート4の時のみ生成）"),
    elementSummary: z.string().nullable().optional().describe("起承転結の要素全体の要約（要素の最後の章の時のみ生成）"),
    characterStates: z.array(CharacterStateSchema).optional().describe("主要キャラクターの現在状態（登場したキャラのみ）"),
    plotThreads: z.array(PlotThreadSchema).optional().describe("伏線・謎・未解決の出来事の追跡"),
});

export type Layer6Output = z.infer<typeof Layer6OutputSchema>;
export type CharacterState = z.infer<typeof CharacterStateSchema>;
export type PlotThread = z.infer<typeof PlotThreadSchema>;
