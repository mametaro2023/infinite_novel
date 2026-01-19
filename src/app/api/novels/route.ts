import { NextRequest, NextResponse } from "next/server";
import { NovelGenerator, serializeNovelState } from "@/pipeline/novel-generator";
import { getSupabase } from "@/db/supabase";
import type { Database } from "@/db/supabase";

export const maxDuration = 60;

type NovelRow = Database["public"]["Tables"]["novels"]["Row"];
type NovelInsert = Database["public"]["Tables"]["novels"]["Insert"];

/**
 * GET: 小説一覧を取得
 */
export async function GET() {
    try {
        const supabase = getSupabase();
        // Only select fields needed for the list view (not full content)
        const { data, error } = await supabase
            .from("novels")
            .select("id, hook, opening, status, created_at, structure")
            .order("created_at", { ascending: false });

        if (error) {
            return NextResponse.json({ error: error.message }, { status: 500 });
        }

        return NextResponse.json({ novels: data });
    } catch (error) {
        console.error("Failed to fetch novels:", error);
        return NextResponse.json(
            { error: "Failed to fetch novels" },
            { status: 500 }
        );
    }
}

/**
 * POST: 新しい小説を初期化（L1のみ実行）
 * body: { hook?: string, userIntent?: string, genreId?: string }
 * returns: { novelId, state, opening }
 */
export async function POST(request: NextRequest) {
    try {
        const body = await request.json().catch(() => ({}));
        const hook = body.hook as string | undefined;
        const userIntent = body.userIntent as string | undefined;
        const genreId = body.genreId as string | undefined;

        const generator = new NovelGenerator();
        const supabase = getSupabase();

        // L1のみ実行（冒頭生成）
        const state = await generator.initializeOpening(hook, (message) => {
            console.log(`[init] ${message}`);
        }, userIntent, genreId);

        // DBに保存
        const novelPayload: NovelInsert = {
            hook: state.hook,
            opening: state.opening,
            structure: null,
            chapters: null,
            status: "opening",
        };

        const { data: novelData, error } = await supabase
            .from("novels")
            .insert(novelPayload)
            .select()
            .single();

        if (error) {
            return NextResponse.json({ error: error.message }, { status: 500 });
        }

        // 型キャスト
        const novel = novelData as NovelRow | null;

        // 状態にIDを設定
        state.id = novel?.id;

        // Persist initial state for recovery
        if (novel?.id) {
            const recoveryState = {
                _internal_state: serializeNovelState(state)
            };
            await supabase.from("story_state").insert({
                novel_id: novel.id,
                plot_threads: recoveryState as any,
                updated_at: new Date().toISOString(),
            });
        }

        return NextResponse.json({
            novelId: novel?.id,
            state: serializeNovelState(state),
            opening: state.opening,
        });
    } catch (error) {
        console.error("Failed to initialize novel:", error);
        return NextResponse.json(
            { error: error instanceof Error ? error.message : "Failed to initialize novel" },
            { status: 500 }
        );
    }
}
