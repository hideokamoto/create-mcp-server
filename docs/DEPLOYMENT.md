# Deployment Guide

このドキュメントサイトは、Cloudflare Workers Static Assetsを使用して自動デプロイされます。

## 自動デプロイ（推奨）

公開は Cloudflare Workers Builds が行います。`main` ブランチにプッシュすると、`docs/` をルートディレクトリとしてビルドし、Worker `docs-create-mcp-server` にデプロイします。結果はコミットの「Workers Builds: docs-create-mcp-server」チェックで確認できます。

リリースの公開だけでは再ビルドされません。リリース情報は次に `main` へプッシュしたときに更新されます。

設定（対象ブランチ、ビルドコマンド、環境変数）は Cloudflare Dashboard の Workers & Pages > docs-create-mcp-server > Settings > Builds にあります。

## 手動デプロイ

`wrangler.toml` の `name` は公開中の Worker 名と異なるため、`--name` を付けます。

```bash
cd docs
pnpm install
pnpm run build
npx wrangler deploy --name docs-create-mcp-server
```

初回は認証が必要です：
```bash
npx wrangler login
```

## Cloudflare Workers Static Assetsについて

このプロジェクトは、Cloudflare Workers の Static Assets 機能を使用しています。

### 特徴

- **高速**: Cloudflareのグローバルネットワークでコンテンツを配信
- **スケーラブル**: 自動的にスケール、トラフィック制限なし
- **シンプル**: Workerスクリプト不要で静的ファイルを直接配信
- **無料**: 静的アセットへのリクエストは無料

### 仕組み

1. Astroで静的サイトをビルド → `dist/` ディレクトリに出力
2. Wranglerが `dist/` 内のファイルをCloudflareにアップロード
3. Cloudflareが静的アセットを自動的に配信（Workerスクリプト不要）

## データの更新

GitHubのリリースノートとREADMEは、ビルド時に自動的に取得されます。

- **リリース情報**: GitHub APIから最新5件を取得
- **README**: リポジトリルートの `README.md` を読み込み

ビルドスクリプト: `docs/scripts/fetch-github-data.js`

### GitHub APIレート制限について

デフォルトでは未認証でGitHub APIにアクセスするため、1時間あたり60リクエストの制限があります。

**推奨**: GitHub Personal Access Tokenを設定してレート制限を回避（1時間あたり5,000リクエスト）

1. [GitHub Settings > Developer settings > Personal access tokens](https://github.com/settings/tokens) でトークンを作成
2. スコープ: `public_repo` （または読み取り専用でOK）
3. 環境変数に設定:
   - ローカル開発: `.env` ファイルに `GITHUB_TOKEN=your_token_here`
   - 本番ビルド: Workers Builds のビルド用の環境変数に設定（推奨。無くてもビルドは通る）

トークンが無いときにレート制限に達すると、リリースの取得に失敗してもビルドは成功し、リリース一覧が空のまま公開されます。空の一覧は次のビルドまで残ります。ビルドログの `✓ Fetched N releases` が 0 になっていないかで確認できます。

## カスタムドメインの設定

### Workers.devサブドメイン

デプロイ後、自動的に `https://docs-create-mcp-server.<your-subdomain>.workers.dev` でアクセス可能。

### カスタムドメイン

1. Cloudflareでドメインを管理
2. `wrangler.toml` に routes を追加:
   ```toml
   routes = [
     { pattern = "docs.example.com", custom_domain = true }
   ]
   ```
3. `main` にプッシュして再デプロイ

または、Cloudflare Dashboardから設定:
1. Workers & Pages > docs-create-mcp-server
2. Settings > Triggers > Custom Domains
3. "Add Custom Domain" でドメインを追加

## ローカル開発

### 開発サーバー

```bash
cd docs
pnpm run dev
```

ブラウザで `http://localhost:4321` を開く

### Wranglerでローカルプレビュー

```bash
cd docs
pnpm run build
npx wrangler dev
```

実際のWorkers環境と同じようにローカルでテスト可能。

## トラブルシューティング

### ビルドが失敗する

- Node.jsのバージョンを確認（pnpm 11 は 22.13 以上が必要）
- `docs/pnpm-lock.yaml` が最新か確認（`pnpm install --frozen-lockfile` が通るか）
- Workers Builds のビルドログを確認

### GitHubデータが取得できない

- GitHub APIのレート制限に達していないか確認
- リポジトリが公開されているか確認
- `scripts/fetch-github-data.js` のリポジトリ名を確認

### デプロイはされるがサイトが表示されない

- `wrangler.toml` の設定を確認
- ビルド出力ディレクトリが `dist` になっているか確認
- Worker名が一意か確認
- Cloudflare Dashboardでデプロイログを確認

### Wranglerのデプロイエラー

```
Error: A request to the Cloudflare API failed.
```

- `npx wrangler whoami` でログイン中のアカウントと権限を確認

## コスト

Cloudflare Workersの無料プランでは:
- 100,000 リクエスト/日
- 静的アセットのストレージは無制限

通常のドキュメントサイトであれば、無料プラン内で運用可能です。

## 参考リンク

- [Cloudflare Workers Static Assets](https://developers.cloudflare.com/workers/static-assets/)
- [Wrangler CLI](https://developers.cloudflare.com/workers/wrangler/)
- [Astro Documentation](https://docs.astro.build/)
