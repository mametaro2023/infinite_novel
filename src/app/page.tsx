"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { GENRES, type Genre } from "@/config/genres";

export default function Home() {
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [userIntent, setUserIntent] = useState("");
  const [selectedGenre, setSelectedGenre] = useState<string | null>(null);
  const router = useRouter();

  async function createNovel() {
    setCreating(true);
    setError(null);
    const basePath = process.env.NEXT_PUBLIC_BASE_PATH || "";
    try {
      const res = await fetch(`${basePath}/api/novels`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          userIntent: userIntent.trim() || undefined,
          genreId: selectedGenre || undefined,
        }),
      });
      const data = await res.json();
      if (data.error) {
        setError(data.error);
      } else {
        // 状態をローカルストレージに保存
        localStorage.setItem(`novel-state-${data.novelId}`, JSON.stringify({
          state: data.state,
          progress: null,
        }));
        router.push(`/novel/${data.novelId}`);
      }
    } catch {
      setError("Failed to create novel");
    } finally {
      setCreating(false);
    }
  }

  return (
    <div className="min-h-screen bg-[#131313] text-neutral-200 font-sans flex flex-col">
      {/* Navigation */}
      <nav className="border-b border-neutral-800">
        <div className="container mx-auto px-4 py-4 max-w-5xl flex items-center justify-between">
          <h1 className="text-xl font-bold text-neutral-100">無限ライトノベル</h1>
          <Link
            href="/bookshelf"
            className="text-neutral-400 hover:text-neutral-200 transition-colors flex items-center gap-2"
          >
            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 6.253v13m0-13C10.832 5.477 9.246 5 7.5 5S4.168 5.477 3 6.253v13C4.168 18.477 5.754 18 7.5 18s3.332.477 4.5 1.253m0-13C13.168 5.477 14.754 5 16.5 5c1.747 0 3.332.477 4.5 1.253v13C19.832 18.477 18.247 18 16.5 18c-1.746 0-3.332.477-4.5 1.253" />
            </svg>
            本棚
          </Link>
        </div>
      </nav>

      {/* Main Content */}
      <main className="flex-1 flex items-center justify-center">
        <div className="container mx-auto px-4 py-12 max-w-2xl">
          {/* Hero */}
          <div className="text-center mb-10">
            <h2 className="text-4xl font-bold text-neutral-100 mb-4">
              あなただけの物語を<br />AIと共に紡ぐ
            </h2>
            <p className="text-neutral-500 text-lg">
              ボタンひとつで、起承転結のある長編小説を生成
            </p>
          </div>

          {/* Genre Selection */}
          <div className="mb-8">
            <label className="block text-neutral-400 text-sm mb-3">
              ジャンルを選んでください
            </label>
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-2">
              {GENRES.map((genre) => (
                <button
                  key={genre.id}
                  onClick={() => setSelectedGenre(selectedGenre === genre.id ? null : genre.id)}
                  disabled={creating}
                  className={`
                    px-3 py-2.5 rounded-lg text-sm font-medium transition-all
                    flex items-center justify-center gap-1.5
                    ${selectedGenre === genre.id
                      ? "bg-white text-black shadow-lg scale-105"
                      : "bg-[#1e1e1e] text-neutral-300 border border-neutral-800 hover:border-neutral-600 hover:bg-[#252525]"
                    }
                    disabled:opacity-50 disabled:cursor-not-allowed
                  `}
                >
                  <span>{genre.emoji}</span>
                  <span>{genre.label}</span>
                </button>
              ))}
            </div>
            {!selectedGenre && (
              <p className="text-neutral-600 text-xs mt-2 text-center">
                未選択の場合はランダムに選ばれます
              </p>
            )}
          </div>

          {/* User Intent Input */}
          <div className="mb-8">
            <label className="block text-neutral-400 text-sm mb-2">
              こだわりがあれば（任意）
            </label>
            <textarea
              value={userIntent}
              onChange={(e) => setUserIntent(e.target.value)}
              placeholder="例: 主人公は復讐を誓う元騎士。終盤まで重い雰囲気を維持して..."
              className="w-full px-4 py-3 bg-[#1e1e1e] border border-neutral-800 rounded-xl text-neutral-200 placeholder-neutral-600 focus:outline-none focus:border-neutral-600 resize-none"
              rows={3}
              disabled={creating}
            />
          </div>

          {/* Create Button */}
          <div className="text-center">
            <button
              onClick={createNovel}
              disabled={creating}
              className="w-full max-w-md px-8 py-4 bg-white text-black rounded-xl font-semibold text-lg shadow-lg hover:bg-neutral-200 transition-all disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {creating ? (
                <span className="flex items-center justify-center gap-3">
                  <svg className="animate-spin h-5 w-5" viewBox="0 0 24 24">
                    <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" fill="none" />
                    <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
                  </svg>
                  冒頭を生成中...
                </span>
              ) : (
                "物語を始める"
              )}
            </button>
          </div>

          {/* Error */}
          {error && (
            <div className="mt-6 p-4 bg-red-900/50 border border-red-800 rounded-xl text-red-300 text-center">
              {error}
            </div>
          )}

          {/* How it works */}
          <div className="mt-12 p-6 bg-[#1e1e1e] border border-neutral-800 rounded-xl">
            <h3 className="text-base font-semibold text-neutral-200 mb-4">📖 どうやって動くの？</h3>
            <ol className="text-neutral-400 text-sm space-y-3 list-decimal list-inside">
              <li>ジャンルを選んで「物語を始める」をクリック</li>
              <li>AIが冒頭500文字を生成し、物語の世界観を確立</li>
              <li>起承転結の構成と詳細な設定資料を自動生成</li>
              <li>「続きを作成」ボタンで、1パートずつ物語が進行</li>
            </ol>
          </div>
        </div>
      </main>

      {/* Footer */}
      <footer className="border-t border-neutral-800 py-6">
        <div className="container mx-auto px-4 max-w-5xl text-center text-neutral-600 text-sm">
          AIが紡ぐ無限の物語
        </div>
      </footer>
    </div>
  );
}
