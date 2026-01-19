import { NextRequest } from "next/server";
import {
    NovelGenerator,
    serializeNovelState,
    deserializeNovelState
} from "@/pipeline/novel-generator";
import { getSupabase } from "@/db/supabase";

export const maxDuration = 120;

/**
 * POST: L5本文生成（ストリーミング版）
 * 既存のcontinueGenerationロジックを使用しつつ、進捗をSSEで送信
 */
export async function POST(
    request: NextRequest,
    { params }: { params: Promise<{ id: string }> }
) {
    try {
        const { id } = await params;
        const body = await request.json();
        const inputState = deserializeNovelState(body.state);
        const action = body.action || "write";

        const generator = new NovelGenerator();
        const supabase = getSupabase();

        // DBから最新の要約を取得して同期
        const { data: currentNovel } = await supabase
            .from("novels")
            .select("chapters")
            .eq("id", id)
            .single();

        if (currentNovel?.chapters) {
            const savedChapters = currentNovel.chapters as { summaries?: unknown[] };
            if (savedChapters.summaries && Array.isArray(savedChapters.summaries)) {
                inputState.summaries = savedChapters.summaries as typeof inputState.summaries;
            }
        }

        // ストリーミングレスポンスを作成
        const encoder = new TextEncoder();
        const stream = new ReadableStream({
            async start(controller) {
                try {
                    // メタ情報を送信
                    const currentChapter = inputState.allChapters[inputState.currentChapterIndex];
                    controller.enqueue(
                        encoder.encode(`data: ${JSON.stringify({
                            type: "meta",
                            chapterNumber: currentChapter?.chapterNumber ?? 1,
                            chapterTitle: currentChapter?.title ?? "",
                            partIndex: inputState.currentPartIndex
                        })}\n\n`)
                    );

                    // 続きを生成（進捗コールバック付き）
                    const { state: updatedState, newText, isCompleted } = await generator.continueGeneration(
                        inputState,
                        (message: string) => {
                            // 進捗メッセージを送信
                            controller.enqueue(
                                encoder.encode(`data: ${JSON.stringify({ type: "progress", message })}\n\n`)
                            );
                        },
                        true // skipSummarization
                    );

                    // 生成完了後、テキストを一括送信
                    if (newText) {
                        controller.enqueue(
                            encoder.encode(`data: ${JSON.stringify({ type: "text", text: newText })}\n\n`)
                        );
                    }

                    // 最新の執筆結果を保存
                    const latestPart = updatedState.writtenParts[updatedState.writtenParts.length - 1];
                    if (latestPart) {
                        const chapterParts = updatedState.writtenParts.filter(p => p.chapterNumber === latestPart.chapterNumber);
                        const chapterContent = chapterParts.map(p => p.text).join("\n\n");

                        const { data: chapterData } = await supabase
                            .from("chapters")
                            .select("id")
                            .eq("novel_id", id)
                            .eq("chapter_number", latestPart.chapterNumber)
                            .single();

                        if (chapterData) {
                            await supabase
                                .from("chapters")
                                .update({ parts: chapterParts, content: chapterContent })
                                .eq("id", chapterData.id);
                        } else {
                            const chapter = updatedState.allChapters.find(
                                c => c.chapterNumber === latestPart.chapterNumber
                            );
                            await supabase.from("chapters").insert({
                                novel_id: id,
                                chapter_number: latestPart.chapterNumber,
                                title: chapter?.title ?? `第${latestPart.chapterNumber}章`,
                                parts: chapterParts,
                                content: chapterContent,
                            });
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

                    // 完了を送信
                    controller.enqueue(
                        encoder.encode(`data: ${JSON.stringify({
                            type: "done",
                            state: serializeNovelState(updatedState),
                            progress: generator.getProgress(updatedState),
                            newText,
                            isCompleted
                        })}\n\n`)
                    );
                    controller.close();
                } catch (error) {
                    const message = error instanceof Error ? error.message : "Unknown error";
                    console.error("[L5 Stream] Error:", error);
                    controller.enqueue(
                        encoder.encode(`data: ${JSON.stringify({ type: "error", error: message })}\n\n`)
                    );
                    controller.close();
                }
            },
        });

        return new Response(stream, {
            headers: {
                "Content-Type": "text/event-stream",
                "Cache-Control": "no-cache",
                "Connection": "keep-alive",
            },
        });
    } catch (error) {
        console.error("Failed to start L5 streaming:", error);
        return new Response(
            JSON.stringify({ error: error instanceof Error ? error.message : "Failed to start streaming" }),
            { status: 500, headers: { "Content-Type": "application/json" } }
        );
    }
}
