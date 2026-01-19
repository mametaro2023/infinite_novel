import { NextRequest, NextResponse } from "next/server";
import { HookGenerator } from "@/services/hook-generator";

export const maxDuration = 60; // Extending timeout for LLM generation

/**
 * GET: Vercel Cronから呼び出され、新しいフックを生成する
 * Authorization header "Bearer ${CRON_SECRET}" or query param "?secret=${CRON_SECRET}" is required.
 */
export async function GET(request: NextRequest) {
    try {
        // 1. Authentication
        const authHeader = request.headers.get("authorization");
        const url = new URL(request.url);
        const querySecret = url.searchParams.get("secret");
        const cronSecret = process.env.CRON_SECRET;

        // Vercel Cron automatically adds Authorization header if CRON_SECRET is set in environment variables
        // We also allow query param for manual testing
        const isAuthorized =
            (authHeader === `Bearer ${cronSecret}`) ||
            (querySecret === cronSecret);

        if (!cronSecret || !isAuthorized) {
            return NextResponse.json(
                { error: "Unauthorized" },
                { status: 401 }
            );
        }

        // 2. Execution
        const generator = new HookGenerator();
        const result = await generator.generateAndSaveHooks(3); // Generate 3 hooks

        return NextResponse.json({
            success: true,
            generated: result.generated,
            hooks: result.hooks,
        });

    } catch (error) {
        console.error("Cron job failed:", error);
        return NextResponse.json(
            { error: "Cron job failed", details: error instanceof Error ? error.message : String(error) },
            { status: 500 }
        );
    }
}
