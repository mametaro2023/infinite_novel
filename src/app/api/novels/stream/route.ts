import { NextRequest } from "next/server";
import { Layer1Improviser } from "@/layers/layer1-improviser";
import { createClientForLayer } from "@/llm/client-factory";

export const maxDuration = 60;

/**
 * POST: L1冒頭生成（ストリーミング版）
 * body: { hook?: string }
 * returns: Server-Sent Events stream
 */
export async function POST(request: NextRequest) {
    try {
        const body = await request.json().catch(() => ({}));
        const hook = body.hook as string | undefined;

        const client = createClientForLayer("L1");
        const improviser = new Layer1Improviser(client);

        // ストリーミングレスポンスを作成
        const encoder = new TextEncoder();
        const stream = new ReadableStream({
            async start(controller) {
                try {
                    let selectedHook = hook;
                    if (!selectedHook) {
                        selectedHook = await improviser.selectRandomHook();
                    }

                    // hookを最初に送信
                    controller.enqueue(
                        encoder.encode(`data: ${JSON.stringify({ type: "hook", hook: selectedHook })}\n\n`)
                    );

                    // ストリーミング生成
                    const { opening } = await improviser.generateStream(
                        selectedHook,
                        (chunk) => {
                            controller.enqueue(
                                encoder.encode(`data: ${JSON.stringify({ type: "chunk", text: chunk })}\n\n`)
                            );
                        }
                    );

                    // 完了を送信
                    controller.enqueue(
                        encoder.encode(`data: ${JSON.stringify({ type: "done", opening, hook: selectedHook })}\n\n`)
                    );
                    controller.close();
                } catch (error) {
                    const message = error instanceof Error ? error.message : "Unknown error";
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
        console.error("Failed to start streaming:", error);
        return new Response(
            JSON.stringify({ error: error instanceof Error ? error.message : "Failed to start streaming" }),
            { status: 500, headers: { "Content-Type": "application/json" } }
        );
    }
}
