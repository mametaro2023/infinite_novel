"use client";

import { useState, useEffect, use } from "react";
import Link from "next/link";

interface Novel {
    id: string;
    hook: string;
    opening: string | null;
    structure: {
        bible?: {
            title: string;
            worldSetting: string;
            mainCharacters: Array<{ name: string; role: string }>;
        };
    } | null;
    chapters: {
        allChapters?: Array<{
            chapterNumber: number;
            title: string;
        }>;
    } | null;
    status: string;
    created_at: string;
}

interface Chapter {
    id: string;
    chapter_number: number;
    title: string;
    content: string | null;
}

interface NovelState {
    id?: string;
    hook: string;
    phase: string;
    opening?: string;
    layer1?: { opening: string };
    layer2?: object;
    bible?: object;
    allChapters: Array<{ chapterNumber: number; title: string }>;
    currentSectionIndex: number;
    currentChapterIndex: number;
    currentPartIndex: number;
    writtenParts: Array<{ text: string; chapterNumber: number; partNumber: number }>;
    generatedText: string;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    [key: string]: any;
}

interface Progress {
    totalParts: number;
    completedParts: number;
    percentage: number;
    currentSection: string;
    currentChapter: number;
    currentPart: number;
}

// エスケープされた改行を実際の改行に変換
function formatText(text: string | null | undefined): string {
    if (!text) return "";
    // \\n や \n を実際の改行に変換
    return text.replace(/\\n/g, "\n");
}

export default function NovelPage({
    params,
}: {
    params: Promise<{ id: string }>;
}) {
    const resolvedParams = use(params);
    const [novel, setNovel] = useState<Novel | null>(null);
    const [chapters, setChapters] = useState<Chapter[]>([]);
    const [loading, setLoading] = useState(true);
    const [generating, setGenerating] = useState(false);
    const [summarizing, setSummarizing] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [selectedView, setSelectedView] = useState<"opening" | number>("opening");
    const [novelState, setNovelState] = useState<NovelState | null>(null);
    const [progress, setProgress] = useState<Progress | null>(null);
    const [latestText, setLatestText] = useState<string>(""); // Keep state for internal tracking
    const [sidebarOpen, setSidebarOpen] = useState(true); // サイドバーの表示状態
    const [generationError, setGenerationError] = useState<string | null>(null); // 生成時のエラー（画面をブロックしない）
    const [fontSize, setFontSize] = useState<"small" | "medium" | "large">("medium");

    // 章切り替え時に一番上までスクロール
    useEffect(() => {
        window.scrollTo({ top: 0, behavior: "smooth" });
    }, [selectedView]);

    useEffect(() => {
        fetchNovel();
        loadStateFromStorage();
    }, [resolvedParams.id]);

    function loadStateFromStorage() {
        const saved = localStorage.getItem(`novel-state-${resolvedParams.id}`);
        if (saved) {
            const parsed = JSON.parse(saved);
            setNovelState(parsed.state);
            setProgress(parsed.progress);
        }
    }

    function saveStateToStorage(state: NovelState, prog: Progress | null) {
        localStorage.setItem(`novel-state-${resolvedParams.id}`, JSON.stringify({
            state,
            progress: prog,
        }));
    }

    async function fetchNovel() {
        const basePath = process.env.NEXT_PUBLIC_BASE_PATH || "";
        try {
            const res = await fetch(`${basePath}/api/novels/${resolvedParams.id}`);
            const data = await res.json();
            if (data.error) {
                setError(data.error);
            } else {
                setNovel(data.novel);
                setChapters(data.chapters || []);

                // Recovery: If we have no local state, try to recover from server
                if (!novelState && data.storyState?.plot_threads?._internal_state) {
                    const recoveredState = data.storyState.plot_threads._internal_state;
                    setNovelState(recoveredState);
                    // Also attempt to calculate progress if possible, or wait for next update
                    // Ideally we should recalculate progress here but state is enough to enable the button
                    console.log("Recovered state from server");

                    // Save to local for future
                    saveStateToStorage(recoveredState, null);
                }
            }
        } catch {
            setError("Failed to fetch novel");
        } finally {
            setLoading(false);
        }
    }

    async function continueGeneration(action: "continue" | "regenerate" = "continue") {
        if (!novelState) return;

        setGenerating(true);
        setSummarizing(false);
        setGenerationError(null);

        const basePath = process.env.NEXT_PUBLIC_BASE_PATH || "";
        try {
            // Step 1: Write (Text Generation) or Regenerate
            // If action is "continue", we use "write" for the backend to skip summarization
            const writeAction = action === "continue" ? "write" : action;

            const res = await fetch(`${basePath}/api/novels/${resolvedParams.id}`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ state: novelState, action: writeAction }),
            });

            const data = await res.json();

            if (data.error) {
                setGenerationError(data.error);
                setGenerating(false);
                return;
            }

            // Update UI with generated text immediately
            setNovelState(data.state);
            setProgress(data.progress);
            setLatestText(data.newText || "");
            saveStateToStorage(data.state, data.progress);

            // L5生成完了 -> generating=false (ボタン有効化)
            setGenerating(false);

            // 新しい章データをすぐに取得（UIに反映）
            await fetchNovel();

            // Step 2: Summarize (if not completed) - 非同期で実行（UIをブロックしない）
            if (!data.isCompleted) {
                setSummarizing(true);

                // L6要約をバックグラウンドで実行（awaitしない）
                fetch(`${basePath}/api/novels/${resolvedParams.id}`, {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ state: data.state, action: "summarize" }),
                })
                    .then(resSum => resSum.json())
                    .then(dataSum => {
                        if (!dataSum.error) {
                            setNovelState(dataSum.state); // State with summary
                            saveStateToStorage(dataSum.state, data.progress);
                        }
                    })
                    .catch(err => {
                        console.error("Summarization error:", err);
                    })
                    .finally(() => {
                        setSummarizing(false);
                    });
            }
        } catch {
            setGenerationError("生成に失敗しました。もう一度お試しください。");
            setGenerating(false);
            setSummarizing(false);
        }
    }

    if (loading) {
        return (
            <div className="min-h-screen bg-[#131313] flex items-center justify-center">
                <div className="text-neutral-400">読み込み中...</div>
            </div>
        );
    }

    if (error || !novel) {
        return (
            <div className="min-h-screen bg-[#131313] flex items-center justify-center">
                <div className="text-center">
                    <p className="text-red-400 mb-4">{error || "小説が見つかりません"}</p>
                    <Link href="/" className="text-neutral-400 hover:text-neutral-200 transition-colors">
                        ← ホームに戻る
                    </Link>
                </div>
            </div>
        );
    }

    const isCompleted = novel.status === "completed" || novelState?.phase === "completed";
    const isOpening = novelState?.phase === "opening";

    // ボタンのラベル
    const getButtonLabel = () => {
        if (generating) return "生成中...";
        if (summarizing) return "同期中...";
        if (!novelState || isOpening) return "続きを作成（物語構成を開始）";
        if (isCompleted) return "完了";
        return `続きを作成（パート${progress?.currentPart ?? 1}/4）`;
    };

    // ボタンが無効化されるかどうか
    const isButtonDisabled = generating || summarizing;

    return (
        <div className="min-h-screen bg-[#131313] text-neutral-200 font-sans">
            <div className="container mx-auto px-4 py-8 max-w-7xl">
                {/* Navigation */}
                <div className="flex items-center gap-4 mb-8">
                    <Link
                        href="/bookshelf"
                        className="text-neutral-500 hover:text-neutral-300 transition-colors"
                    >
                        ← 本棚に戻る
                    </Link>
                    <span className="text-neutral-700">|</span>
                    <Link
                        href="/"
                        className="text-neutral-500 hover:text-neutral-300 transition-colors"
                    >
                        新しい物語を作る
                    </Link>
                </div>

                {/* Novel Header */}
                <header className="mb-8">
                    <div className="flex items-center gap-3 mb-4">
                        <span
                            className={`px-3 py-1 rounded-full text-xs font-medium ${isCompleted
                                ? "bg-green-500/10 text-green-400 border border-green-500/20"
                                : isOpening
                                    ? "bg-yellow-500/10 text-yellow-400 border border-yellow-500/20"
                                    : "bg-blue-500/10 text-blue-400 border border-blue-500/20"
                                }`}
                        >
                            {isCompleted
                                ? "完成"
                                : isOpening
                                    ? "冒頭のみ"
                                    : "執筆中"}
                        </span>
                        <span className="text-slate-500 text-sm">
                            {new Date(novel.created_at).toLocaleDateString("ja-JP")}
                        </span>
                    </div>
                    <h1 className="text-3xl font-bold text-neutral-100 mb-4 tracking-tight">
                        {novel.structure?.bible?.title || "無題の小説"}
                    </h1>
                    <p className="text-neutral-400 italic">{novel.hook}</p>
                </header>

                {/* Generate Button & Progress */}
                {
                    novelState && !isCompleted && (
                        <div className="mb-12 p-6 bg-[#1e1e1e] border border-neutral-800 rounded-xl shadow-sm">
                            <div className="flex items-center justify-between mb-4">
                                <div>
                                    <h2 className="text-lg font-medium text-neutral-200">
                                        {isOpening ? "冒頭が完成しました" : "執筆進捗"}
                                    </h2>
                                    {progress && !isOpening && (
                                        <p className="text-neutral-500 text-sm mt-1">
                                            {progress.currentSection} - 第{progress.currentChapter}章 パート{progress.currentPart}/4
                                        </p>
                                    )}
                                </div>
                                <div className="flex gap-3">
                                    {/* Regenerate Button */}
                                    {!isOpening && (
                                        <button
                                            onClick={() => continueGeneration("regenerate")}
                                            disabled={isButtonDisabled}
                                            className="px-4 py-2 bg-neutral-800 hover:bg-neutral-700 rounded-lg text-sm font-medium text-neutral-300 transition-all disabled:opacity-50 disabled:cursor-not-allowed border border-neutral-700"
                                            title="直前のパートを削除して書き直します"
                                        >
                                            書き直し
                                        </button>
                                    )}

                                    <button
                                        onClick={() => continueGeneration("continue")}
                                        disabled={isButtonDisabled}
                                        className="px-6 py-2 bg-white hover:bg-neutral-200 text-black rounded-lg text-sm font-medium transition-all disabled:opacity-50 disabled:cursor-not-allowed shadow-sm"
                                    >
                                        {generating ? (
                                            <span className="flex items-center gap-2">
                                                <svg className="animate-spin h-4 w-4" viewBox="0 0 24 24">
                                                    <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" fill="none" />
                                                    <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
                                                </svg>
                                                生成中...
                                            </span>
                                        ) : summarizing ? (
                                            <span className="flex items-center gap-2">
                                                <svg className="animate-spin h-4 w-4" viewBox="0 0 24 24">
                                                    <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" fill="none" />
                                                    <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
                                                </svg>
                                                同期中...
                                            </span>
                                        ) : (
                                            getButtonLabel()
                                        )}
                                    </button>
                                </div>
                            </div>

                            {/* Progress Bar */}
                            {progress && !isOpening && (
                                <>
                                    <div className="w-full bg-neutral-800 rounded-full h-1.5 overflow-hidden">
                                        <div
                                            className="bg-neutral-200 h-1.5 rounded-full transition-all"
                                            style={{ width: `${progress.percentage}%` }}
                                        />
                                    </div>
                                    <p className="text-neutral-500 text-xs mt-2 text-right">
                                        {Math.round(progress.percentage)}% 完了
                                    </p>
                                </>
                            )}
                        </div>
                    )
                }

                {/* Completed Notice */}
                {
                    isCompleted && (
                        <div className="mb-8 p-6 bg-green-500/10 border border-green-500/30 rounded-2xl">
                            <p className="text-green-400 text-center">🎉 小説が完成しました！</p>
                        </div>
                    )
                }


                {/* Error Toast */}
                {
                    generationError && (
                        <div className="fixed top-6 right-6 z-50 p-4 bg-red-900/90 text-red-100 rounded-lg shadow-xl border border-red-800 flex items-center gap-3 animate-slide-in backdrop-blur-sm">
                            <span className="text-sm font-medium">{generationError}</span>
                            <button onClick={() => setGenerationError(null)} className="p-1 hover:bg-white/10 rounded-full transition-colors">
                                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                                </svg>
                            </button>
                        </div>
                    )
                }

                {/* サイドバー トグルボタン (Mobile Adjustments) */}
                <button
                    onClick={() => setSidebarOpen(!sidebarOpen)}
                    className="fixed left-6 bottom-6 z-40 p-3 bg-neutral-800 text-neutral-300 hover:bg-neutral-700 border border-neutral-700 rounded-full shadow-lg transition-all"
                    title={sidebarOpen ? "目次を隠す" : "目次を表示"}
                >
                    {sidebarOpen ? (
                        <svg className="w-5 h-5 text-slate-300" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11 19l-7-7 7-7m8 14l-7-7 7-7" />
                        </svg>
                    ) : (
                        <svg className="w-5 h-5 text-slate-300" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6h16M4 12h16M4 18h16" />
                        </svg>
                    )}
                </button>

                <div className={`grid gap-12 transition-all duration-300 ${sidebarOpen ? "lg:grid-cols-[240px_1fr]" : "lg:grid-cols-1"}`}>
                    {/* Sidebar - Navigation */}
                    <aside className={`space-y-2 transition-all duration-300 ${sidebarOpen ? "opacity-100" : "hidden lg:hidden"}`}>
                        <div className="flex items-center justify-between mb-6">
                            <h2 className="text-sm font-semibold text-neutral-400 uppercase tracking-wider">Contents</h2>
                            {/* Font Size Control */}
                            <div className="flex bg-neutral-800 rounded-md p-0.5 border border-neutral-700">
                                <button
                                    onClick={() => setFontSize("small")}
                                    className={`px-2 py-0.5 text-xs rounded-sm transition-colors ${fontSize === "small" ? "bg-neutral-600 text-white" : "text-neutral-400 hover:text-white"}`}
                                >
                                    A
                                </button>
                                <button
                                    onClick={() => setFontSize("medium")}
                                    className={`px-2 py-0.5 text-sm rounded-sm transition-colors ${fontSize === "medium" ? "bg-neutral-600 text-white" : "text-neutral-400 hover:text-white"}`}
                                >
                                    A
                                </button>
                                <button
                                    onClick={() => setFontSize("large")}
                                    className={`px-2 py-0.5 text-base rounded-sm transition-colors ${fontSize === "large" ? "bg-neutral-600 text-white" : "text-neutral-400 hover:text-white"}`}
                                >
                                    A
                                </button>
                            </div>
                        </div>

                        {/* Opening */}
                        <button
                            onClick={() => setSelectedView("opening")}
                            className={`w-full text-left p-3 rounded-lg transition-all border-l-2 ${selectedView === "opening"
                                ? "bg-neutral-800/50 border-white text-white"
                                : "border-transparent text-neutral-400 hover:bg-neutral-800/30 hover:text-neutral-300"
                                }`}
                        >
                            <span className="text-xs font-medium block mb-0.5 opacity-70">Prologue</span>
                            <span className="text-sm">冒頭</span>
                        </button>

                        {/* Written Chapters */}
                        {chapters.map((chapter) => (
                            <button
                                key={chapter.id}
                                onClick={() => setSelectedView(chapter.chapter_number)}
                                className={`w-full text-left p-3 rounded-lg transition-all border-l-2 ${selectedView === chapter.chapter_number
                                    ? "bg-neutral-800/50 border-white text-white"
                                    : "border-transparent text-neutral-400 hover:bg-neutral-800/30 hover:text-neutral-300"
                                    }`}
                            >
                                <span className="text-xs font-medium block mb-0.5 opacity-70">
                                    Chapter {chapter.chapter_number}
                                </span>
                                <span className="text-sm">{chapter.title}</span>
                            </button>
                        ))}

                        {/* Planned Chapters */}
                        {novelState?.allChapters
                            ?.filter(ch => !chapters.some(c => c.chapter_number === ch.chapterNumber))
                            .map((ch) => (
                                <div
                                    key={ch.chapterNumber}
                                    className="p-3 pl-3.5 border-l-2 border-transparent text-neutral-600 opacity-60"
                                >
                                    <span className="text-xs font-medium block mb-0.5">
                                        Chapter {ch.chapterNumber}
                                    </span>
                                    <span className="text-sm">{ch.title}</span>
                                </div>
                            ))}
                    </aside>

                    {/* Main Content - 読書エリア */}
                    <main className="min-w-0">
                        <div className="max-w-prose mx-auto">
                            {selectedView === "opening" ? (
                                <article className="bg-[#1e1e1e] p-8 md:p-12 rounded-xl shadow-sm border border-neutral-800/50">
                                    <h2 className="text-2xl font-bold text-neutral-100 mb-8 font-sans border-b border-neutral-800 pb-4">冒頭</h2>
                                    <div
                                        className={`text-neutral-300 leading-loose whitespace-pre-wrap ${fontSize === "small" ? "text-base" : fontSize === "large" ? "text-xl" : "text-lg"}`}
                                        style={{ fontFamily: "var(--font-noto-serif-jp), serif" }}
                                    >
                                        {formatText(novel.opening) || "冒頭がまだ生成されていません"}
                                    </div>
                                </article>
                            ) : (
                                <article className="bg-[#1e1e1e] p-8 md:p-12 rounded-xl shadow-sm border border-neutral-800/50">
                                    {(() => {
                                        const chapter = chapters.find(
                                            (c) => c.chapter_number === selectedView
                                        );
                                        if (!chapter) return <p className="text-neutral-500">この章はまだ執筆されていません</p>;
                                        return (
                                            <>
                                                <div className="mb-8 border-b border-neutral-800 pb-4">
                                                    <h2 className="text-sm font-bold text-neutral-500 font-sans uppercase tracking-wider mb-1">
                                                        Chapter {chapter?.chapter_number}
                                                    </h2>
                                                    <h3 className="text-2xl text-neutral-100 font-sans font-bold">
                                                        {chapter?.title}
                                                    </h3>
                                                </div>
                                                <div
                                                    className={`text-neutral-300 leading-loose whitespace-pre-wrap ${fontSize === "small" ? "text-base" : fontSize === "large" ? "text-xl" : "text-lg"}`}
                                                    style={{ fontFamily: "var(--font-noto-serif-jp), serif" }}
                                                >
                                                    {(() => {
                                                        let content = formatText(chapter?.content);
                                                        // Chapter 1の場合、冒頭と同じ文章が含まれていれば削除する
                                                        if (chapter?.chapter_number === 1 && novel?.opening) {
                                                            const openingText = formatText(novel.opening);
                                                            if (content.startsWith(openingText)) {
                                                                content = content.replace(openingText, "").trim();
                                                            }
                                                        }
                                                        return content || "この章はまだ執筆されていません";
                                                    })()}
                                                </div>
                                            </>
                                        );
                                    })()}
                                </article>
                            )}

                            {/* Bottom Navigation */}
                            <div className="mt-12 pt-8 flex justify-between items-center text-sm font-medium">
                                {selectedView !== "opening" && typeof selectedView === "number" && selectedView > 1 ? (
                                    <button
                                        onClick={() => setSelectedView(selectedView - 1)}
                                        className="text-neutral-400 hover:text-neutral-200 flex items-center gap-2 transition-colors"
                                    >
                                        ← 前の章
                                    </button>
                                ) : selectedView !== "opening" && (
                                    <button
                                        onClick={() => setSelectedView("opening")}
                                        className="text-neutral-400 hover:text-neutral-200 flex items-center gap-2 transition-colors"
                                    >
                                        ← プロローグ
                                    </button>
                                )}

                                {selectedView === "opening" && chapters.length > 0 ? (
                                    <button
                                        onClick={() => setSelectedView(1)}
                                        className="px-6 py-2.5 bg-white text-black hover:bg-neutral-200 rounded-lg shadow-sm transition-all flex items-center gap-2"
                                    >
                                        第1章へ読む →
                                    </button>
                                ) : typeof selectedView === "number" && chapters.find(c => c.chapter_number === selectedView + 1) ? (
                                    <button
                                        onClick={() => setSelectedView(selectedView + 1)}
                                        className="px-6 py-2.5 bg-white text-black hover:bg-neutral-200 rounded-lg shadow-sm transition-all flex items-center gap-2"
                                    >
                                        次の章へ →
                                    </button>
                                ) : !isCompleted && !isOpening && (
                                    <button
                                        onClick={() => continueGeneration("continue")}
                                        disabled={isButtonDisabled}
                                        className="px-6 py-2.5 bg-white text-black hover:bg-neutral-200 rounded-lg shadow-sm transition-all disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-2"
                                    >
                                        {generating ? "生成中..." : "続きを書く →"}
                                    </button>
                                )}
                            </div>
                        </div>
                    </main>
                </div>
            </div>
        </div>
    );
}
