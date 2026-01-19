import { NextRequest, NextResponse } from "next/server";
import {
    NovelGenerator,
    serializeNovelState,
    deserializeNovelState
} from "@/pipeline/novel-generator";
import { getSupabase } from "@/db/supabase";
import type { Database } from "@/db/supabase";

export const maxDuration = 120; // 2分

type NovelRow = Database["public"]["Tables"]["novels"]["Row"];
type ChapterRow = Database["public"]["Tables"]["chapters"]["Row"];
type ChapterInsert = Database["public"]["Tables"]["chapters"]["Insert"];
type StoryStateInsert = Database["public"]["Tables"]["story_state"]["Insert"];

/**
 * GET: 特定の小説を取得
 */
export async function GET(
    request: NextRequest,
    { params }: { params: Promise<{ id: string }> }
) {
    try {
        const { id } = await params;
        const supabase = getSupabase();

        // 並行リクエストで高速化 + 必要なカラムのみ取得
        const [
            { data: novel, error: novelError },
            { data: chapters },
            { data: storyState }
        ] = await Promise.all([
            supabase.from("novels").select("id, hook, opening, structure, chapters, status, created_at").eq("id", id).single(),
            supabase.from("chapters").select("id, novel_id, chapter_number, title, content").eq("novel_id", id).order("chapter_number", { ascending: true }),
            supabase.from("story_state").select("id, novel_id, plot_threads").eq("novel_id", id).single()
        ]);

        if (novelError) {
            return NextResponse.json({ error: novelError.message }, { status: 404 });
        }

        return NextResponse.json({
            novel,
            chapters: chapters ?? [],
            storyState,
        });
    } catch (error) {
        console.error("Failed to fetch novel:", error);
        return NextResponse.json(
            { error: "Failed to fetch novel" },
            { status: 500 }
        );
    }
}

/**
 * POST: 続きを生成（continueGeneration）
 * body: { state: NovelState }
 */
export async function POST(
    request: NextRequest,
    { params }: { params: Promise<{ id: string }> }
) {
    try {
        const { id } = await params;
        const body = await request.json();
        const inputState = deserializeNovelState(body.state);
        const action = body.action || "continue"; // continue | regenerate | write | summarize

        const generator = new NovelGenerator();
        const supabase = getSupabase();

        // DBから最新の要約を取得して同期（クライアントのstateは古い可能性があるため）
        const { data: currentNovel } = await supabase
            .from("novels")
            .select("chapters")  // Only need chapters column
            .eq("id", id)
            .single();

        if (currentNovel?.chapters) {
            const savedChapters = currentNovel.chapters as any;
            if (savedChapters.summaries && Array.isArray(savedChapters.summaries)) {
                // 最新の要約で上書き
                inputState.summaries = savedChapters.summaries;
            }
        }

        // Action: Regenerateの場合、Undoを実行
        if (action === "regenerate") {
            const prevPartCount = inputState.writtenParts.length;
            generator.undoLastPart(inputState);
            console.log(`[Regenerate] Undid last part. Written parts: ${prevPartCount} -> ${inputState.writtenParts.length}`);
        }

        // Action: Summarize (2nd step of split execution)
        if (action === "summarize") {
            console.log("[Summarize] Starting summarization for latest part...");
            const updatedState = await generator.summarizeLatestPart(inputState);
            console.log("[Summarize] Completed.");

            // Update DB with new summaries
            const { data: latestNovel } = await supabase
                .from("novels")
                .select("chapters")  // Only need chapters column
                .eq("id", id)
                .single();

            if (latestNovel?.chapters) {
                const chaptersJson = latestNovel.chapters as any;
                await supabase
                    .from("novels")
                    .update({
                        chapters: {
                            ...chaptersJson,
                            summaries: updatedState.summaries,
                        }
                    })
                    .eq("id", id);
            }

            // Also update the latest part's narrativeSummary in DB if needed
            // (We update the whole chapter content/parts below anyway? No, summarize only updates summaries.
            // But writtenParts also get updated with narrativeSummary in memory.)

            // We should persist the narrativeSummary update to the chapters table too.
            const latestPart = updatedState.writtenParts[updatedState.writtenParts.length - 1];
            if (latestPart) {
                const chapterParts = updatedState.writtenParts.filter(p => p.chapterNumber === latestPart.chapterNumber);
                const chapterContent = chapterParts.map(p => p.text).join("\n\n");

                // Get chapter ID
                const { data: chapterData } = await supabase
                    .from("chapters")
                    .select("id")
                    .eq("novel_id", id)
                    .eq("chapter_number", latestPart.chapterNumber)
                    .single();

                if (chapterData) {
                    await supabase
                        .from("chapters")
                        .update({
                            parts: chapterParts as any, // Updated parts with summary
                            content: chapterContent,
                        })
                        .eq("id", chapterData.id);
                }
            }

            return NextResponse.json({
                novelId: id,
                state: serializeNovelState(updatedState),
                progress: generator.getProgress(updatedState),
                isCompleted: updatedState.phase === "completed",
            });
        }

        // Action: Write (1st step, or original continue)
        // If action is "write", skip summarization.
        const skipSummarization = action === "write";

        // 続きを生成
        const { state: updatedState, newText, isCompleted, pendingTasks } = await generator.continueGeneration(
            inputState,
            (message) => {
                console.log(`[continue] ${message}`);
            },
            skipSummarization
        );

        // 最新の執筆結果を保存（該当の章全体を上書き同期）
        const latestPart = updatedState.writtenParts[updatedState.writtenParts.length - 1];
        if (latestPart) {
            // この章の全パートを取得（整合性を保つため、追記ではなく再構築）
            const chapterParts = updatedState.writtenParts.filter(p => p.chapterNumber === latestPart.chapterNumber);
            const chapterContent = chapterParts.map(p => p.text).join("\n\n");

            const { data: chapterData } = await supabase
                .from("chapters")
                .select("id")
                .eq("novel_id", id)
                .eq("chapter_number", latestPart.chapterNumber)
                .single();

            if (chapterData) {
                // Update
                await supabase
                    .from("chapters")
                    .update({
                        parts: chapterParts, // 全パートを更新
                        content: chapterContent,
                    })
                    .eq("id", chapterData.id);
            } else {
                // Insert
                const chapter = updatedState.allChapters.find(
                    c => c.chapterNumber === latestPart.chapterNumber
                );
                const chapterInsert: ChapterInsert = {
                    novel_id: id,
                    chapter_number: latestPart.chapterNumber,
                    title: chapter?.title ?? `第${latestPart.chapterNumber}章`,
                    parts: chapterParts,
                    content: chapterContent,
                };
                await supabase.from("chapters").insert(chapterInsert);
            }
        }

        // 小説データを更新
        await supabase
            .from("novels")
            .update({
                structure: updatedState.layer2 ?? null,
                chapters: {
                    sectionPlans: updatedState.sectionPlans,
                    allChapters: updatedState.allChapters,
                    summaries: updatedState.summaries,
                },
                status: isCompleted ? "completed" : "writing",
            })
            .eq("id", id);

        // バックグラウンドタスク（Layer 6の要約生成など）を実行
        // "write"アクションの場合は要約をスキップしているのでpendingTasksは空か、意図的に無視する
        // 従来モード("continue")の場合は同期的に待つ（今回の変更で安全のため）
        if (pendingTasks && pendingTasks.length > 0 && !skipSummarization) {
            console.log("Executing side tasks (sync)...");
            await Promise.all(pendingTasks);
            console.log("Side tasks completed.");

            // Note: If we are not skipping summarization, we might need to update the DB here with summaries
            // But the code below updates 'novels' table with updatedState.summaries anyway.
            // Wait, continueGeneration updates state.summaries in memory.
            // If background task pushes to it, we need to wait for it before saving state.
            // That's why we await Promise.all above.
        }

        // State persistence: Serialize partial state to story_state table for recovery
        // Since we can't easily add columns, we use story_state.plot_threads (JSON) to store recovery data
        const recoveryState = {
            _internal_state: serializeNovelState(updatedState)
        };

        const { data: existingStoryState } = await supabase
            .from("story_state")
            .select("id")
            .eq("novel_id", id)
            .single();

        if (existingStoryState) {
            await supabase.from("story_state").update({
                plot_threads: recoveryState as any, // Storing full state in JSON column
                updated_at: new Date().toISOString(),
            }).eq("id", existingStoryState.id);
        } else {
            await supabase.from("story_state").insert({
                novel_id: id,
                plot_threads: recoveryState as any,
                updated_at: new Date().toISOString(),
            });
        }

        return NextResponse.json({
            novelId: id,
            state: serializeNovelState(updatedState),
            progress: generator.getProgress(updatedState),
            newText,
            isCompleted,
        });
    } catch (error) {
        console.error("Failed to continue generation:", error);
        return NextResponse.json(
            { error: error instanceof Error ? error.message : "Failed to generate" },
            { status: 500 }
        );
    }
}

/**
 * DELETE: 小説を削除
 */
export async function DELETE(
    request: NextRequest,
    { params }: { params: Promise<{ id: string }> }
) {
    try {
        const { id } = await params;
        const supabase = getSupabase();

        const { error } = await supabase.from("novels").delete().eq("id", id);

        if (error) {
            return NextResponse.json({ error: error.message }, { status: 500 });
        }

        return NextResponse.json({ success: true });
    } catch (error) {
        console.error("Failed to delete novel:", error);
        return NextResponse.json(
            { error: "Failed to delete novel" },
            { status: 500 }
        );
    }
}
