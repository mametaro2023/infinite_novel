import { NextRequest, NextResponse } from "next/server";
import { getSupabase } from "@/db/supabase";

/**
 * GET: フック一覧を取得
 */
export async function GET() {
    try {
        const supabase = getSupabase();
        const { data, error } = await supabase
            .from("hooks")
            .select("*")
            .order("created_at", { ascending: false });

        if (error) {
            return NextResponse.json({ error: error.message }, { status: 500 });
        }

        return NextResponse.json({ hooks: data });
    } catch (error) {
        console.error("Failed to fetch hooks:", error);
        return NextResponse.json(
            { error: "Failed to fetch hooks" },
            { status: 500 }
        );
    }
}

/**
 * POST: 新しいフックを追加
 * body: { text: string, category?: string }
 */
export async function POST(request: NextRequest) {
    try {
        const body = await request.json();
        const { text, category } = body;

        if (!text || typeof text !== "string" || text.trim().length === 0) {
            return NextResponse.json(
                { error: "text is required" },
                { status: 400 }
            );
        }

        const supabase = getSupabase();
        const { data, error } = await supabase
            .from("hooks")
            .insert({
                text: text.trim(),
                category: category?.trim() || null,
            })
            .select()
            .single();

        if (error) {
            return NextResponse.json({ error: error.message }, { status: 500 });
        }

        return NextResponse.json({ hook: data }, { status: 201 });
    } catch (error) {
        console.error("Failed to create hook:", error);
        return NextResponse.json(
            { error: "Failed to create hook" },
            { status: 500 }
        );
    }
}
