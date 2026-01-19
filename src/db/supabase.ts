import { createClient, SupabaseClient } from "@supabase/supabase-js";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Json = Record<string, any> | any[] | string | number | boolean | null;

export type Database = {
    public: {
        Tables: {
            novels: {
                Row: {
                    id: string;
                    hook: string;
                    opening: string | null;
                    structure: Json | null;
                    chapters: Json | null;
                    status: string;
                    created_at: string;
                };
                Insert: {
                    id?: string;
                    hook: string;
                    opening?: string | null;
                    structure?: Json | null;
                    chapters?: Json | null;
                    status?: string;
                    created_at?: string;
                };
                Update: {
                    id?: string;
                    hook?: string;
                    opening?: string | null;
                    structure?: Json | null;
                    chapters?: Json | null;
                    status?: string;
                    created_at?: string;
                };
                Relationships: [];
            };
            chapters: {
                Row: {
                    id: string;
                    novel_id: string;
                    chapter_number: number;
                    title: string;
                    parts: Json | null;
                    content: string | null;
                    created_at: string;
                };
                Insert: {
                    id?: string;
                    novel_id: string;
                    chapter_number: number;
                    title: string;
                    parts?: Json | null;
                    content?: string | null;
                    created_at?: string;
                };
                Update: {
                    id?: string;
                    novel_id?: string;
                    chapter_number?: number;
                    title?: string;
                    parts?: Json | null;
                    content?: string | null;
                    created_at?: string;
                };
                Relationships: [];
            };
            story_state: {
                Row: {
                    id: string;
                    novel_id: string;
                    progress_summary: string | null;
                    characters: Json | null;
                    plot_threads: Json | null;
                    updated_at: string;
                };
                Insert: {
                    id?: string;
                    novel_id: string;
                    progress_summary?: string | null;
                    characters?: Json | null;
                    plot_threads?: Json | null;
                    updated_at?: string;
                };
                Update: {
                    id?: string;
                    novel_id?: string;
                    progress_summary?: string | null;
                    characters?: Json | null;
                    plot_threads?: Json | null;
                    updated_at?: string;
                };
                Relationships: [];
            };
            hooks: {
                Row: {
                    id: string;
                    text: string;
                    category: string | null;
                    is_active: boolean;
                    created_at: string;
                };
                Insert: {
                    id?: string;
                    text: string;
                    category?: string | null;
                    is_active?: boolean;
                    created_at?: string;
                };
                Update: {
                    id?: string;
                    text?: string;
                    category?: string | null;
                    is_active?: boolean;
                    created_at?: string;
                };
                Relationships: [];
            };
        };
        Views: Record<string, never>;
        Functions: Record<string, never>;
        Enums: Record<string, never>;
        CompositeTypes: Record<string, never>;
    };
};

/**
 * Create Supabase client
 */
export function createSupabaseClient(): SupabaseClient<Database> {
    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const supabaseKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

    if (!supabaseUrl || !supabaseKey) {
        throw new Error("Missing Supabase environment variables");
    }

    return createClient<Database>(supabaseUrl, supabaseKey);
}

/**
 * Singleton client for server-side use
 */
let supabaseInstance: SupabaseClient<Database> | null = null;

export function getSupabase(): SupabaseClient<Database> {
    if (!supabaseInstance) {
        supabaseInstance = createSupabaseClient();
    }
    return supabaseInstance;
}

