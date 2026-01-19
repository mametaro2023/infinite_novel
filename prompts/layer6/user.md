以下の情報を元に要約とキャラクター状態を作成してください。

## 今回の執筆内容
### 章タイトル
{{currentChapterTitle}}
### パート番号
{{partNumber}}
### 本文
{{targetText}}

## 条件
- 章の終わりですか？: {{isChapterEnd}}
- 要素（起承転結）の終わりですか？: {{isElementEnd}}

## コンテキスト情報
### 同じ章の過去パートの要約
{{previousPartSummaries}}

### 過去の章の要約（要素レベル）
{{previousChapterSummaries}}

### バイブルに登録されている主要キャラクター
{{mainCharacters}}

### 既存の伏線リスト（更新・追加してください）
{{existingPlotThreads}}

## 出力してほしいこと
1. partSummary: このパートの要約
2. chapterSummary: 章の終わりならば章全体の要約（そうでなければnull）
3. elementSummary: 要素の終わりならば要素全体の要約（そうでなければnull）
4. characterStates: このパートで登場・言及されたキャラクターの現在状態
5. plotThreads: 更新された伏線リスト（既存の伏線を引き継ぎ、新規追加・ステータス更新を反映）

