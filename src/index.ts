#!/usr/bin/env node
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";

const DEFAULT_BASE_URL = process.env.EVERYTHING_BASE_URL || "http://127.0.0.1";
const DEFAULT_LIMIT = 50;
const MAX_LIMIT = 500;
const FILETIME_EPOCH_OFFSET_MS = 11644473600000;

type EverythingResult = {
  name?: string;
  path?: string;
  size?: string | number;
  date_modified?: string | number;
  type?: string;
};

type SearchItem = {
  path: string;
  name: string;
  extension: string;
  size: number;
  sizeHuman: string;
  modifiedTime: string | null;
  isDirectory: boolean;
};

const server = new McpServer({
  name: "everything-mcp",
  version: "0.1.0",
});

function textResult(text: string) {
  return { content: [{ type: "text" as const, text }] };
}

function jsonResult(value: unknown) {
  return textResult(JSON.stringify(value, null, 2));
}

function clampLimit(value: unknown): number {
  const parsed = Number.parseInt(String(value ?? ""), 10);
  if (!Number.isFinite(parsed)) return DEFAULT_LIMIT;
  return Math.min(Math.max(parsed, 1), MAX_LIMIT);
}

function asArray(value: string | string[] | undefined): string[] {
  if (Array.isArray(value)) return value.map((item) => item.trim()).filter(Boolean);
  return value ? [value.trim()].filter(Boolean) : [];
}

function extensionOf(name: string): string {
  const index = name.lastIndexOf(".");
  return index >= 0 ? name.slice(index + 1).toLowerCase() : "";
}

function parseNumber(value: unknown): number {
  const parsed = Number.parseInt(String(value ?? ""), 10);
  return Number.isFinite(parsed) ? parsed : 0;
}

function formatBytes(bytes: number): string {
  const units = ["B", "KB", "MB", "GB", "TB", "PB"];
  let value = Math.abs(bytes);
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit += 1;
  }
  const decimals = unit === 0 ? 0 : value >= 100 ? 1 : 2;
  return `${bytes < 0 ? "-" : ""}${value.toFixed(decimals)} ${units[unit]}`;
}

function filetimeToIso(value: unknown): string | null {
  const filetime = parseNumber(value);
  if (!filetime) return null;
  return new Date(filetime / 10000 - FILETIME_EPOCH_OFFSET_MS).toISOString();
}

function buildSearchQuery({
  query,
  under,
  extensions,
  recentDays,
  includeFiles,
  includeFolders,
  allowAllDrives,
}: {
  query?: string;
  under?: string;
  extensions?: string[];
  recentDays?: number;
  includeFiles?: boolean;
  includeFolders?: boolean;
  allowAllDrives?: boolean;
}): string {
  const parts: string[] = [];
  const normalizedExtensions = (extensions ?? []).map((extension) => extension.replace(/^\./, "")).filter(Boolean);

  if (query?.trim()) parts.push(query.trim());
  if (normalizedExtensions.length > 0) parts.push(`ext:${normalizedExtensions.join(";")}`);
  if (recentDays) parts.push(`dm:last${Math.max(1, Math.floor(recentDays))}days`);
  if (includeFiles && !includeFolders) parts.push("file:");
  if (includeFolders && !includeFiles) parts.push("folder:");
  if (under?.trim()) {
    parts.push(`"${under.trim()}"`);
  } else if (!allowAllDrives) {
    throw new Error("Refusing unscoped Everything search. Pass under/path or set allowAllDrives=true.");
  }

  return parts.join(" ").trim() || "*";
}

function normalizeResult(result: EverythingResult): SearchItem {
  const name = String(result.name ?? "");
  const parent = String(result.path ?? "");
  const fullPath = parent ? `${parent}\\${name}` : name;
  const size = parseNumber(result.size);

  return {
    path: fullPath,
    name,
    extension: extensionOf(name),
    size,
    sizeHuman: formatBytes(size),
    modifiedTime: filetimeToIso(result.date_modified),
    isDirectory: result.type === "folder",
  };
}

function dedupe(items: SearchItem[]): SearchItem[] {
  const seen = new Set<string>();
  const output: SearchItem[] = [];
  for (const item of items) {
    const key = item.path.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    output.push(item);
  }
  return output;
}

async function queryEverything({
  baseUrl = DEFAULT_BASE_URL,
  search,
  limit = DEFAULT_LIMIT,
  sort,
  ascending,
}: {
  baseUrl?: string;
  search: string;
  limit?: number;
  sort?: string;
  ascending?: boolean;
}) {
  const url = new URL("/", baseUrl);
  url.searchParams.set("search", search);
  url.searchParams.set("json", "1");
  url.searchParams.set("count", String(clampLimit(limit)));
  url.searchParams.set("path_column", "1");
  url.searchParams.set("size_column", "1");
  url.searchParams.set("date_modified_column", "1");
  if (sort) url.searchParams.set("sort", sort);
  if (ascending !== undefined) url.searchParams.set("ascending", ascending ? "1" : "0");

  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`Everything HTTP returned ${response.status} for ${url.origin}.`);
  }

  const payload = (await response.json()) as {
    totalResults?: number;
    results?: EverythingResult[];
  };
  const items = dedupe((payload.results ?? []).map(normalizeResult));
  const totalFound = Number(payload.totalResults ?? items.length);

  return {
    items,
    count: items.length,
    totalFound,
    truncated: totalFound > items.length,
    request: {
      baseUrl,
      search,
      limit: clampLimit(limit),
      sort: sort ?? null,
      ascending: ascending ?? null,
    },
  };
}

const commonSearchSchema = {
  query: z.string().default("").describe('Everything search text, such as "report" or "ext:png".'),
  under: z.string().optional().describe("Optional folder scope. Recommended to avoid searching every drive."),
  path: z.string().optional().describe("Alias for under."),
  extension: z.string().optional().describe('Single extension, such as "png" or ".aep".'),
  extensions: z.array(z.string()).default([]).describe('Multiple extensions, such as ["png", "jpg"].'),
  recentDays: z.number().int().positive().optional().describe("Only include items modified in the last N days."),
  includeFiles: z.boolean().default(true),
  includeFolders: z.boolean().default(true),
  limit: z.number().int().positive().max(MAX_LIMIT).default(DEFAULT_LIMIT),
  sort: z.string().optional().describe('Everything sort name, such as "size" or "date_modified".'),
  ascending: z.boolean().optional(),
  baseUrl: z.string().default(DEFAULT_BASE_URL).describe("Everything HTTP base URL."),
  allowAllDrives: z.boolean().default(false).describe("Allow search without under/path scope."),
};

server.registerTool(
  "check_server",
  {
    title: "Check Server",
    description: "Check whether Everything HTTP is reachable and returning JSON.",
    inputSchema: {
      baseUrl: z.string().default(DEFAULT_BASE_URL),
    },
  },
  async (input) => {
    const result = await queryEverything({
      baseUrl: input.baseUrl,
      search: "*",
      limit: 1,
    });
    return jsonResult({
      ok: true,
      baseUrl: input.baseUrl,
      totalFound: result.totalFound,
      sampleCount: result.count,
    });
  },
);

server.registerTool(
  "search_files",
  {
    title: "Search Files",
    description: "Search Everything HTTP. Read-only; returns paths, sizes, modified times, and folder/file flags.",
    inputSchema: commonSearchSchema,
  },
  async (input) => {
    const under = input.under || input.path;
    const extensions = [...asArray(input.extension), ...input.extensions];
    const search = buildSearchQuery({
      query: input.query,
      under,
      extensions,
      recentDays: input.recentDays,
      includeFiles: input.includeFiles,
      includeFolders: input.includeFolders,
      allowAllDrives: input.allowAllDrives,
    });
    const result = await queryEverything({
      baseUrl: input.baseUrl,
      search,
      limit: input.limit,
      sort: input.sort,
      ascending: input.ascending,
    });

    return jsonResult({
      ...result,
      warning: under || input.allowAllDrives ? null : "unscoped_search",
    });
  },
);

server.registerTool(
  "recent_files",
  {
    title: "Recent Files",
    description: "Find recently modified files under a folder or, if explicitly allowed, all indexed drives.",
    inputSchema: {
      under: z.string().optional(),
      path: z.string().optional(),
      days: z.number().int().positive().default(7),
      extensions: z.array(z.string()).default([]),
      limit: z.number().int().positive().max(MAX_LIMIT).default(DEFAULT_LIMIT),
      baseUrl: z.string().default(DEFAULT_BASE_URL),
      allowAllDrives: z.boolean().default(false),
    },
  },
  async (input) => {
    const under = input.under || input.path;
    const search = buildSearchQuery({
      under,
      extensions: input.extensions,
      recentDays: input.days,
      includeFiles: true,
      includeFolders: false,
      allowAllDrives: input.allowAllDrives,
    });
    return jsonResult(
      await queryEverything({
        baseUrl: input.baseUrl,
        search,
        limit: input.limit,
        sort: "date_modified",
        ascending: false,
      }),
    );
  },
);

server.registerTool(
  "extension_summary",
  {
    title: "Extension Summary",
    description: "Search files and aggregate returned results by extension. Increase limit for broader samples.",
    inputSchema: {
      query: z.string().default(""),
      under: z.string().optional(),
      path: z.string().optional(),
      recentDays: z.number().int().positive().optional(),
      limit: z.number().int().positive().max(MAX_LIMIT).default(500),
      baseUrl: z.string().default(DEFAULT_BASE_URL),
      allowAllDrives: z.boolean().default(false),
    },
  },
  async (input) => {
    const under = input.under || input.path;
    const search = buildSearchQuery({
      query: input.query,
      under,
      recentDays: input.recentDays,
      includeFiles: true,
      includeFolders: false,
      allowAllDrives: input.allowAllDrives,
    });
    const result = await queryEverything({
      baseUrl: input.baseUrl,
      search,
      limit: input.limit,
      sort: "size",
      ascending: false,
    });
    const summary = new Map<string, { extension: string; files: number; size: number }>();

    for (const item of result.items.filter((entry) => !entry.isDirectory)) {
      const extension = item.extension || "[no extension]";
      const row = summary.get(extension) ?? { extension, files: 0, size: 0 };
      row.files += 1;
      row.size += item.size;
      summary.set(extension, row);
    }

    return jsonResult({
      request: result.request,
      sampled: result.count,
      totalFound: result.totalFound,
      truncated: result.truncated,
      summary: [...summary.values()]
        .sort((a, b) => b.size - a.size)
        .map((row) => ({
          ...row,
          sizeHuman: formatBytes(row.size),
        })),
    });
  },
);

const transport = new StdioServerTransport();
await server.connect(transport);
