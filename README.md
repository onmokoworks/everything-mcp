# Everything MCP

[日本語](./README.ja.md) | [English](./README.md)

Read-only MCP server for [Everything](https://www.voidtools.com/) HTTP search on Windows.

It talks to Everything's built-in HTTP server, requests JSON output, and returns file/folder paths, sizes, modification times, and simple summaries.

## Tools

- `check_server`: Verify that Everything HTTP is reachable.
- `search_files`: Search files and folders with optional folder scope, extensions, recency, sorting, and limit.
- `recent_files`: Shortcut for recently modified files.
- `extension_summary`: Aggregate a sample of search results by extension.

The server never deletes, moves, opens, or modifies files.

## Everything Setup

Enable Everything's HTTP server first:

1. Open Everything.
2. Go to `Tools` -> `Options` -> `HTTP Server`.
3. Enable the HTTP server.
4. Prefer binding it to `127.0.0.1`.
5. Use port `80`, or set `EVERYTHING_BASE_URL` to the port you choose.

Recommended local-only settings:

```text
HTTP server enabled: yes
Bind to: 127.0.0.1
Port: 80
```

## Install

```powershell
git clone https://github.com/onmokoworks/everything-mcp.git
cd everything-mcp
npm install
npm run build
```

This produces `dist/index.js`, which is the file your MCP client should run.

## MCP Config

Replace `C:\\path\\to\\everything-mcp` with the folder where you cloned this repo.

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

For Codex, add the server to `C:\\Users\\<you>\\.codex\\config.toml`:

```toml
[mcp_servers.everything]
command = 'node'
args = ['C:\path\to\everything-mcp\dist\index.js']
startup_timeout_sec = 120

[mcp_servers.everything.env]
EVERYTHING_BASE_URL = 'http://127.0.0.1'
```

After changing MCP configuration, restart the MCP client or open a new session so it reloads the server list.

## Usage Notes

By default, broad all-drive searches are refused. Pass `under` or `path` to scope the search:

```json
{
  "query": "invoice",
  "under": "D:\\Data",
  "extensions": ["pdf"],
  "limit": 25
}
```

To intentionally search all indexed drives, set:

```json
{
  "query": "ext:aep",
  "allowAllDrives": true
}
```

## Smoke Test

```powershell
node .\dist\index.js
```

The process waits for MCP JSON-RPC messages over stdio, so it will appear idle. Press `Ctrl+C` to stop it.

## Privacy

Everything search results expose full local file and folder paths. Keep the Everything HTTP server bound to `127.0.0.1` unless you intentionally want other machines to see your file listing.

Do not publish logs or result dumps without checking for private project names, user names, and local paths.
