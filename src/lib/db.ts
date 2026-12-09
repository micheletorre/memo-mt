import "server-only";
import { Pool } from "pg";
import { attachDatabasePool } from "@vercel/functions";
import type { ExtractedMetadata, MemoryRecord } from "./types";

declare global {
  var __memoPool: Pool | undefined;
  var __memoSchemaReady: Promise<void> | undefined;
}

export function isDatabaseConfigured(): boolean {
  return Boolean(process.env.DATABASE_URL);
}

export function getPool(): Pool {
  if (!process.env.DATABASE_URL) {
    throw new Error("DATABASE_URL is not configured.");
  }

  if (!globalThis.__memoPool) {
    const pool = new Pool({
      connectionString: process.env.DATABASE_URL,
      max: 10,
      idleTimeoutMillis: 30_000,
      connectionTimeoutMillis: 10_000,
    });
    attachDatabasePool(pool);
    globalThis.__memoPool = pool;
  }

  return globalThis.__memoPool;
}

export async function ensureSchema(): Promise<void> {
  if (!globalThis.__memoSchemaReady) {
    globalThis.__memoSchemaReady = (async () => {
      const pool = getPool();
      await pool.query(`
        CREATE EXTENSION IF NOT EXISTS pg_trgm;
        CREATE TABLE IF NOT EXISTS memories (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          raw_text TEXT NOT NULL,
          search_text TEXT NOT NULL,
          extracted JSONB NOT NULL DEFAULT '{}'::jsonb,
          occurred_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );
        CREATE INDEX IF NOT EXISTS idx_memories_occurred_at
          ON memories (occurred_at DESC);
        CREATE INDEX IF NOT EXISTS idx_memories_fts_it
          ON memories USING GIN (to_tsvector('italian', search_text));
        CREATE INDEX IF NOT EXISTS idx_memories_trgm
          ON memories USING GIN (search_text gin_trgm_ops);
      `);
    })().catch((err) => {
      globalThis.__memoSchemaReady = undefined;
      throw err;
    });
  }
  return globalThis.__memoSchemaReady;
}

export function buildSearchText(rawText: string, extracted: ExtractedMetadata): string {
  const parts: string[] = [rawText];
  if (extracted.short_title) parts.push(extracted.short_title);
  if (extracted.from_location) parts.push(extracted.from_location);
  if (extracted.to_locations?.length) parts.push(...extracted.to_locations);
  if (extracted.tags?.length) parts.push(...extracted.tags);
  if (extracted.items?.length) {
    for (const item of extracted.items) {
      parts.push(item.name);
      if (item.qty !== undefined && item.qty !== null) {
        parts.push(String(item.qty));
      }
    }
  }
  return parts.join(" ");
}

function mapRow(row: {
  id: string;
  raw_text: string;
  extracted: ExtractedMetadata;
  occurred_at: Date | string;
  created_at: Date | string;
  updated_at: Date | string;
}): MemoryRecord {
  return {
    id: row.id,
    raw_text: row.raw_text,
    extracted: row.extracted,
    occurred_at: new Date(row.occurred_at).toISOString(),
    created_at: new Date(row.created_at).toISOString(),
    updated_at: new Date(row.updated_at).toISOString(),
  };
}

export async function createMemory(
  rawText: string,
  extracted: ExtractedMetadata,
  occurredAt?: string
): Promise<MemoryRecord> {
  await ensureSchema();
  const pool = getPool();
  const searchText = buildSearchText(rawText, extracted);
  const occurred = occurredAt ? new Date(occurredAt) : new Date();

  const res = await pool.query(
    `
    INSERT INTO memories (raw_text, search_text, extracted, occurred_at)
    VALUES ($1, $2, $3::jsonb, $4)
    RETURNING id, raw_text, extracted, occurred_at, created_at, updated_at
    `,
    [rawText.trim(), searchText, JSON.stringify(extracted), occurred.toISOString()]
  );

  return mapRow(res.rows[0]);
}

export async function searchMemories(options: {
  query?: string;
  location?: string;
  limit?: number;
}): Promise<{
  memories: MemoryRecord[];
  locations: string[];
  totalCount: number;
}> {
  await ensureSchema();
  const pool = getPool();
  const limit = Math.min(Math.max(options.limit ?? 50, 1), 100);
  const q = (options.query ?? "").trim();
  const loc = (options.location ?? "").trim();

  const conditions: string[] = [];
  const params: unknown[] = [];

  if (q) {
    params.push(q);
    const qIdx = params.length;
    conditions.push(`(
      to_tsvector('italian', search_text) @@ websearch_to_tsquery('italian', $${qIdx})
      OR search_text ILIKE '%' || $${qIdx} || '%'
      OR similarity(search_text, $${qIdx}) > 0.18
    )`);
  }

  if (loc) {
    params.push(loc);
    const lIdx = params.length;
    conditions.push(`(
      extracted->>'from_location' ILIKE $${lIdx}
      OR EXISTS (
        SELECT 1 FROM jsonb_array_elements_text(COALESCE(extracted->'to_locations', '[]'::jsonb)) AS t(val)
        WHERE t.val ILIKE $${lIdx}
      )
    )`);
  }

  const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";
  const orderClause = q
    ? `ORDER BY
        ts_rank(to_tsvector('italian', search_text), websearch_to_tsquery('italian', $1)) DESC,
        similarity(search_text, $1) DESC,
        occurred_at DESC`
    : `ORDER BY occurred_at DESC`;

  params.push(limit);
  const limitIdx = params.length;

  const [rowsRes, countRes, locsRes] = await Promise.all([
    pool.query(
      `
      SELECT id, raw_text, extracted, occurred_at, created_at, updated_at
      FROM memories
      ${whereClause}
      ${orderClause}
      LIMIT $${limitIdx}
      `,
      params
    ),
    pool.query(`SELECT COUNT(*)::int AS total FROM memories`),
    pool.query(`
      SELECT DISTINCT loc FROM (
        SELECT extracted->>'from_location' AS loc FROM memories
        UNION ALL
        SELECT jsonb_array_elements_text(COALESCE(extracted->'to_locations', '[]'::jsonb)) AS loc FROM memories
      ) sub
      WHERE loc IS NOT NULL AND btrim(loc) <> ''
      ORDER BY loc ASC
      LIMIT 24
    `),
  ]);

  return {
    memories: rowsRes.rows.map(mapRow),
    locations: locsRes.rows.map((r: { loc: string }) => r.loc),
    totalCount: countRes.rows[0]?.total ?? 0,
  };
}

export async function updateMemory(
  id: string,
  rawText: string,
  extracted: ExtractedMetadata
): Promise<MemoryRecord | null> {
  await ensureSchema();
  const pool = getPool();
  const searchText = buildSearchText(rawText, extracted);
  const res = await pool.query(
    `
    UPDATE memories
    SET raw_text = $2,
        search_text = $3,
        extracted = $4::jsonb,
        updated_at = NOW()
    WHERE id = $1
    RETURNING id, raw_text, extracted, occurred_at, created_at, updated_at
    `,
    [id, rawText.trim(), searchText, JSON.stringify(extracted)]
  );
  if (res.rowCount === 0) return null;
  return mapRow(res.rows[0]);
}

export async function deleteMemory(id: string): Promise<boolean> {
  await ensureSchema();
  const pool = getPool();
  const res = await pool.query(`DELETE FROM memories WHERE id = $1`, [id]);
  return (res.rowCount ?? 0) > 0;
}
