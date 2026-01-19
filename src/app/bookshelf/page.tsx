"use client";

import { useState, useEffect } from "react";
import Link from "next/link";

interface Novel {
    id: string;
    hook: string;
    opening: string | null;
    status: string;
    created_at: string;
    structure?: {
        bible?: { title: string };
    };
}

export default function BookshelfPage() {
    const [novels, setNovels] = useState<Novel[]>([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);

    useEffect(() => {
        fetchNovels();
    }, []);

    async function fetchNovels() {
        const basePath = process.env.NEXT_PUBLIC_BASE_PATH || "";
        try {
            const res = await fetch(`${basePath}/api/novels`);
            const data = await res.json();
            if (data.error) {
                setError(data.error);
            } else {
                setNovels(data.novels || []);
            }
        } catch {
            setError("Failed to fetch novels");
        } finally {
            setLoading(false);
        }
    }

    async function deleteNovel(id: string, e: React.MouseEvent) {
        e.preventDefault();
        e.stopPropagation();
        if (!confirm("この小説を削除しますか？")) return;

        const basePath = process.env.NEXT_PUBLIC_BASE_PATH || "";
        try {
            const res = await fetch(`${basePath}/api/novels/${id}`, {
                method: "DELETE",
            });
            if (res.ok) {
                setNovels(novels.filter((n) => n.id !== id));
            }
        } catch {
            setError("削除に失敗しました");
        }
    }

    return (
        <div className="min-h-screen bg-[#131313] text-neutral-200 font-sans">
            <div className="container mx-auto px-4 py-12 max-w-5xl">
                {/* Header */}
                <header className="flex items-center justify-between mb-12">
                    <div>
                        <h1 className="text-3xl font-bold text-neutral-100 tracking-tight">
                            本棚
                        </h1>
                        <p className="text-neutral-500 mt-1">あなたの物語コレクション</p>
                    </div>
                    <Link
                        href="/"
                        className="px-6 py-2 bg-white text-black rounded-lg font-medium hover:bg-neutral-200 transition-all"
                    >
                        新しい物語を作る
                    </Link>
                </header>

                {/* Error */}
                {error && (
                    <div className="max-w-2xl mx-auto mb-8 p-4 bg-red-900/50 border border-red-800 rounded-xl text-red-300 text-center">
                        {error}
                    </div>
                )}

                {/* Novel List */}
                {loading ? (
                    <div className="text-center text-neutral-500 py-20">読み込み中...</div>
                ) : novels.length === 0 ? (
                    <div className="text-center text-neutral-600 py-20">
                        <p className="text-xl mb-2">まだ小説がありません</p>
                        <p className="mb-6">最初の物語を作成してみましょう</p>
                        <Link
                            href="/"
                            className="inline-block px-6 py-2 bg-white text-black rounded-lg font-medium hover:bg-neutral-200 transition-all"
                        >
                            物語を作成
                        </Link>
                    </div>
                ) : (
                    <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
                        {novels.map((novel) => (
                            <Link
                                key={novel.id}
                                href={`/novel/${novel.id}`}
                                className="group relative block p-6 bg-[#1e1e1e] border border-neutral-800 rounded-xl hover:border-neutral-600 transition-all"
                            >
                                {/* Delete Button */}
                                <button
                                    onClick={(e) => deleteNovel(novel.id, e)}
                                    className="absolute top-3 right-3 p-2 rounded-lg opacity-0 group-hover:opacity-100 hover:bg-neutral-700 transition-all text-neutral-500 hover:text-red-400"
                                    title="削除"
                                >
                                    <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                                    </svg>
                                </button>

                                <div className="flex items-center justify-between mb-3">
                                    <span
                                        className={`px-3 py-1 rounded-full text-xs font-medium ${novel.status === "completed"
                                            ? "bg-green-500/10 text-green-400 border border-green-500/20"
                                            : novel.status === "writing"
                                                ? "bg-blue-500/10 text-blue-400 border border-blue-500/20"
                                                : novel.status === "opening"
                                                    ? "bg-yellow-500/10 text-yellow-400 border border-yellow-500/20"
                                                    : "bg-neutral-700 text-neutral-400"
                                            }`}
                                    >
                                        {novel.status === "completed"
                                            ? "完成"
                                            : novel.status === "writing"
                                                ? "執筆中"
                                                : novel.status === "opening"
                                                    ? "冒頭のみ"
                                                    : novel.status}
                                    </span>
                                    <span className="text-neutral-600 text-sm">
                                        {new Date(novel.created_at).toLocaleDateString("ja-JP")}
                                    </span>
                                </div>
                                <h3 className="text-neutral-100 font-semibold mb-2">
                                    {novel.structure?.bible?.title || "無題"}
                                </h3>
                                <p className="text-neutral-400 text-sm line-clamp-2 mb-3">
                                    {novel.hook}
                                </p>
                                {novel.opening && (
                                    <p className="text-neutral-600 text-sm line-clamp-2">
                                        {novel.opening}
                                    </p>
                                )}
                                <div className="mt-4 text-neutral-400 text-sm group-hover:text-neutral-200 transition-colors">
                                    {novel.status === "completed" ? "読む →" : "続きを書く →"}
                                </div>
                            </Link>
                        ))}
                    </div>
                )}
            </div>
        </div>
    );
}
