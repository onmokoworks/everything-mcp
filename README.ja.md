# Everything MCP

[日本語](./README.ja.md) | [English](./README.md)

[Everything](https://www.voidtools.com/) のHTTPサーバーを使って、MCPクライアントからローカルファイル検索を行う読み取り専用MCPサーバーです。

EverythingのHTTP JSON出力を読み、ファイル/フォルダのパス、サイズ、更新日時、簡単な集計を返します。

## できること

- `check_server`: Everything HTTPに接続できるか確認します。
- `search_files`: クエリ、検索対象フォルダ、拡張子、更新日時、並び順、件数を指定して検索します。
- `recent_files`: 最近更新されたファイルを探します。
- `extension_summary`: 検索結果のサンプルを拡張子別に集計します。

このサーバーはファイルを削除・移動・開く・変更することはありません。

## Everything側の設定

先にEverythingのHTTPサーバーを有効にしてください。

1. Everythingを開きます。
2. `ツール` -> `オプション` -> `HTTPサーバー` を開きます。
3. HTTPサーバーを有効にします。
4. バインド先は `127.0.0.1` を推奨します。
5. ポートは `80`、または任意のポートを使う場合は `EVERYTHING_BASE_URL` に指定します。

推奨設定:

```text
HTTP server enabled: yes
Bind to: 127.0.0.1
Port: 80
```

## セットアップ

```powershell
git clone https://github.com/onmokoworks/everything-mcp.git
cd everything-mcp
npm install
npm run build
```

ビルド後に生成される `dist/index.js` が、MCPクライアントから起動するファイルです。

## MCP設定例

`C:\\path\\to\\everything-mcp` は、このリポジトリをcloneしたフォルダに置き換えてください。

```json
{
  "mcpServers": {
    "everything": {
      "command": "node",
      "args": ["C:\\path\\to\\everything-mcp\\dist\\index.js"],
      "env": {
        "EVERYTHING_BASE_URL": "http://127.0.0.1"
      }
    }
  }
}
```

Codexで使う場合は、`C:\\Users\\<you>\\.codex\\config.toml` に次のように追加します。

```toml
[mcp_servers.everything]
command = 'node'
args = ['C:\path\to\everything-mcp\dist\index.js']
startup_timeout_sec = 120

[mcp_servers.everything.env]
EVERYTHING_BASE_URL = 'http://127.0.0.1'
```

MCP設定を変更した後は、クライアントの再起動または新しいセッションの開始が必要です。

## 使い方のメモ

デフォルトでは、全ドライブを対象にする広い検索は拒否します。通常は `under` または `path` で検索範囲を指定してください。

```json
{
  "query": "invoice",
  "under": "D:\\Data",
  "extensions": ["pdf"],
  "limit": 25
}
```

全インデックス対象を検索したい場合は、明示的に `allowAllDrives` を `true` にします。

```json
{
  "query": "ext:aep",
  "allowAllDrives": true
}
```

## 動作確認

```powershell
node .\dist\index.js
```

このコマンドはMCPのJSON-RPCメッセージをstdioで待ち受けるため、何も表示されず待機しているように見えます。終了するには `Ctrl+C` を押してください。

## プライバシー

Everythingの検索結果には、ローカルのファイル/フォルダのフルパスが含まれます。意図して他の端末から見せたい場合を除き、Everything HTTPサーバーは `127.0.0.1` にバインドしてください。

ログや検索結果のダンプを共有する前に、ユーザー名、プロジェクト名、ローカルパスなどが含まれていないか確認してください。

## License

MIT License. See [LICENSE](LICENSE).
