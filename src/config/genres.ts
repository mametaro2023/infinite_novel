/**
 * ジャンル定義
 * 各ジャンルはID、表示名、emoji、および詳細な特徴説明を持つ
 * プロンプトにはジャンル名ではなく特徴説明を渡す
 */

export interface Genre {
    id: string;
    label: string;
    emoji: string;
    description: string; // プロンプトに渡す特徴説明
}

export const GENRES: Genre[] = [
    {
        id: "fantasy",
        label: "ファンタジー",
        emoji: "⚔️",
        description:
            "剣と魔法の世界観。魔法や魔物、異世界、冒険者ギルド、ダンジョン探索などの要素を含む。壮大な世界設定と成長物語が特徴。神話的・伝説的なモチーフを活用し、読者を非日常の世界へ誘う。",
    },
    {
        id: "romance",
        label: "恋愛・ラブコメ",
        emoji: "💕",
        description:
            "恋愛を主軸としたストーリー。ラブコメディ要素、青春、ドキドキする展開、甘酸っぱい感情描写が特徴。ヒロイン（またはヒーロー）との関係性の発展を丁寧に描く。誤解やすれ違いから生まれるコミカルな展開も含む。",
    },
    {
        id: "mystery",
        label: "ミステリー・サスペンス",
        emoji: "🔍",
        description:
            "謎解き、事件、伏線回収が魅力。推理要素、緊張感のある展開、意外な真相の解明を描く。読者に「謎を解きたい」と思わせる仕掛けと、論理的な解決を重視。心理戦や頭脳戦も含む。",
    },
    {
        id: "scifi",
        label: "SF",
        emoji: "🚀",
        description:
            "科学技術や未来社会をテーマにした物語。宇宙、AI、ロボット、仮想現実、タイムトラベル、近未来テクノロジーなどを題材に、科学的な考察と想像力を融合させる。人類の可能性や技術の光と影を描く。",
    },
    {
        id: "horror",
        label: "ホラー・超自然",
        emoji: "👻",
        description:
            "恐怖、怪異、超常現象を扱う物語。心理的な恐怖、じわじわと迫る不安感、予想外の展開で読者を震え上がらせる。幽霊、呪い、怪物、都市伝説などのモチーフを活用。日常に潜む異常を描く。",
    },
    {
        id: "action",
        label: "アクション・冒険",
        emoji: "🔥",
        description:
            "スピード感のある戦闘、スリリングな展開、ピンチからの逆転が魅力。バトルシーン、追跡劇、冒険の旅を迫力ある描写で表現。主人公の成長と共に強敵との対決を重ねていく熱い物語。",
    },
    {
        id: "comedy",
        label: "コメディ",
        emoji: "😂",
        description:
            "笑いを主軸にした物語。ギャグ、ツッコミ、ボケ、シュールな展開、パロディなどで読者を楽しませる。テンポの良い会話劇、ドタバタ喜劇、キャラクター同士の掛け合いが特徴。",
    },
    {
        id: "drama",
        label: "ドラマ",
        emoji: "🎭",
        description:
            "人間関係や感情の機微を深く描く物語。葛藤、成長、挫折と再起、家族や友情の絆を丁寧に描写。キャラクターの内面に深く入り込み、共感と感動を呼び起こす。重厚なテーマ性を持つ。",
    },
    {
        id: "slice_of_life",
        label: "日常系",
        emoji: "☀️",
        description:
            "日常の中にある小さな幸せや発見を描く物語。ゆったりとしたペース、温かみのある描写、ほっこりする展開が特徴。何気ない日常の中に潜む面白さや感動を見つけ出す。癒し系の雰囲気。",
    },
    {
        id: "boys_love",
        label: "BL",
        emoji: "🌸",
        description:
            "男性同士の恋愛や絆を描く物語。繊細な感情描写、関係性の発展、心理的な葛藤と受容のプロセスを丁寧に描く。美しい情景描写と情緒的な文体が特徴。",
    },
];

/**
 * IDからジャンルを取得
 */
export function getGenreById(id: string): Genre | undefined {
    return GENRES.find((g) => g.id === id);
}

/**
 * ランダムにジャンルを1つ取得
 */
export function getRandomGenre(): Genre {
    const index = Math.floor(Math.random() * GENRES.length);
    return GENRES[index];
}
