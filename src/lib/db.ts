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
        CREATE EXTENSION IF NOT EXISTS vector;
        CREATE TABLE IF NOT EXISTS memories (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          raw_text TEXT NOT NULL,
          search_text TEXT NOT NULL,
          extracted JSONB NOT NULL DEFAULT '{}'::jsonb,
          occurred_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          remind_at TIMESTAMPTZ,
          reminded_at TIMESTAMPTZ,
          completed_at TIMESTAMPTZ,
          embedding vector(768),
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );
        ALTER TABLE memories ADD COLUMN IF NOT EXISTS remind_at TIMESTAMPTZ;
        ALTER TABLE memories ADD COLUMN IF NOT EXISTS reminded_at TIMESTAMPTZ;
        ALTER TABLE memories ADD COLUMN IF NOT EXISTS completed_at TIMESTAMPTZ;
        ALTER TABLE memories ADD COLUMN IF NOT EXISTS embedding vector(768);
        CREATE INDEX IF NOT EXISTS idx_memories_occurred_at
          ON memories (occurred_at DESC);
        CREATE INDEX IF NOT EXISTS idx_memories_due_reminders
          ON memories (remind_at)
          WHERE remind_at IS NOT NULL AND reminded_at IS NULL AND completed_at IS NULL;
        CREATE INDEX IF NOT EXISTS idx_memories_fts_it
          ON memories USING GIN (to_tsvector('italian', search_text));
        CREATE INDEX IF NOT EXISTS idx_memories_trgm
          ON memories USING GIN (search_text gin_trgm_ops);
        CREATE INDEX IF NOT EXISTS idx_memories_embedding
          ON memories USING hnsw (embedding vector_cosine_ops);

        CREATE TABLE IF NOT EXISTS push_subscriptions (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          endpoint TEXT UNIQUE NOT NULL,
          p256dh TEXT NOT NULL,
          auth TEXT NOT NULL,
          user_agent TEXT,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );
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
  remind_at?: Date | string | null;
  reminded_at?: Date | string | null;
  completed_at?: Date | string | null;
  created_at: Date | string;
  updated_at: Date | string;
}): MemoryRecord {
  return {
    id: row.id,
    raw_text: row.raw_text,
    extracted: row.extracted,
    occurred_at: new Date(row.occurred_at).toISOString(),
    remind_at: row.remind_at ? new Date(row.remind_at).toISOString() : null,
    reminded_at: row.reminded_at ? new Date(row.reminded_at).toISOString() : null,
    completed_at: row.completed_at ? new Date(row.completed_at).toISOString() : null,
    created_at: new Date(row.created_at).toISOString(),
    updated_at: new Date(row.updated_at).toISOString(),
  };
}

export async function createMemory(
  rawText: string,
  extracted: ExtractedMetadata,
  occurredAt?: string,
  remindAt?: string | null
): Promise<MemoryRecord> {
  await ensureSchema();
  const pool = getPool();
  const searchText = buildSearchText(rawText, extracted);
  const occurred = occurredAt ? new Date(occurredAt) : new Date();
  const remindVal = remindAt ? new Date(remindAt) : null;
  const remindIso =
    remindVal && !Number.isNaN(remindVal.getTime()) ? remindVal.toISOString() : null;

  const res = await pool.query(
    `
    INSERT INTO memories (raw_text, search_text, extracted, occurred_at, remind_at)
    VALUES ($1, $2, $3::jsonb, $4, $5)
    RETURNING id, raw_text, extracted, occurred_at, remind_at, reminded_at, completed_at, created_at, updated_at
    `,
    [rawText.trim(), searchText, JSON.stringify(extracted), occurred.toISOString(), remindIso]
  );

  return mapRow(res.rows[0]);
}

export async function searchMemories(options: {
  query?: string;
  location?: string;
  limit?: number;
  queryEmbedding?: number[] | null;
}): Promise<{
  memories: MemoryRecord[];
  locations: string[];
  totalCount: number;
  upcomingCount: number;
}> {
  await ensureSchema();
  const pool = getPool();
  const limit = Math.min(Math.max(options.limit ?? 50, 1), 100);
  const q = (options.query ?? "").trim();
  const loc = (options.location ?? "").trim();
  const vecStr =
    options.queryEmbedding && options.queryEmbedding.length === 768
      ? `[${options.queryEmbedding.join(",")}]`
      : null;

  const conditions: string[] = [];
  const params: unknown[] = [];
  let vecIdx = -1;

  if (q) {
    params.push(q);
    const qIdx = params.length;
    let semanticClause = "";
    if (vecStr) {
      params.push(vecStr);
      vecIdx = params.length;
      semanticClause = ` OR (embedding IS NOT NULL AND (embedding <=> $${vecIdx}::vector) < 0.42)`;
    }
    conditions.push(`(
      to_tsvector('italian', search_text) @@ websearch_to_tsquery('italian', $${qIdx})
      OR search_text ILIKE '%' || $${qIdx} || '%'
      OR similarity(search_text, $${qIdx}) > 0.18
      ${semanticClause}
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
        (
          ts_rank(to_tsvector('italian', search_text), websearch_to_tsquery('italian', $1)) * 2.0
          + similarity(search_text, $1)
          ${vecIdx > 0 ? `+ CASE WHEN embedding IS NOT NULL THEN GREATEST(0, 1 - (embedding <=> $${vecIdx}::vector)) * 1.5 ELSE 0 END` : ""}
        ) DESC,
        occurred_at DESC`
    : `ORDER BY occurred_at DESC`;

  params.push(limit);
  const limitIdx = params.length;

  const [rowsRes, countRes, upcomingRes, locsRes] = await Promise.all([
    pool.query(
      `
      SELECT id, raw_text, extracted, occurred_at, remind_at, reminded_at, completed_at, created_at, updated_at
      FROM memories
      ${whereClause}
      ${orderClause}
      LIMIT $${limitIdx}
      `,
      params
    ),
    pool.query(`SELECT COUNT(*)::int AS total FROM memories`),
    pool.query(
      `SELECT COUNT(*)::int AS upcoming FROM memories WHERE remind_at IS NOT NULL AND completed_at IS NULL`
    ),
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
    upcomingCount: upcomingRes.rows[0]?.upcoming ?? 0,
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
    RETURNING id, raw_text, extracted, occurred_at, remind_at, reminded_at, completed_at, created_at, updated_at
    `,
    [id, rawText.trim(), searchText, JSON.stringify(extracted)]
  );
  if (res.rowCount === 0) return null;
  return mapRow(res.rows[0]);
}

export async function enrichMemoryMetadata(
  id: string,
  rawText: string,
  extracted: ExtractedMetadata,
  remindAt?: string | null,
  embedding?: number[] | null,
  overwriteRemindAt = false
): Promise<void> {
  await ensureSchema();
  const pool = getPool();
  const searchText = buildSearchText(rawText, extracted);
  const remindVal = remindAt ? new Date(remindAt) : null;
  const remindIso =
    remindVal && !Number.isNaN(remindVal.getTime()) ? remindVal.toISOString() : null;
  const vecStr =
    embedding && embedding.length === 768 ? `[${embedding.join(",")}]` : null;

  await pool.query(
    `
    UPDATE memories
    SET search_text = $2,
        extracted = $3::jsonb,
        remind_at = CASE WHEN $6 THEN COALESCE($4, remind_at) ELSE COALESCE(remind_at, $4) END,
        embedding = COALESCE($5::vector, embedding),
        updated_at = NOW()
    WHERE id = $1
    `,
    [id, searchText, JSON.stringify(extracted), remindIso, vecStr, overwriteRemindAt]
  );
}

export async function deleteMemory(id: string): Promise<boolean> {
  await ensureSchema();
  const pool = getPool();
  const res = await pool.query(`DELETE FROM memories WHERE id = $1`, [id]);
  return (res.rowCount ?? 0) > 0;
}

export interface PushSubscriptionRow {
  endpoint: string;
  p256dh: string;
  auth: string;
}

export async function savePushSubscription(
  sub: PushSubscriptionRow,
  userAgent?: string
): Promise<void> {
  await ensureSchema();
  const pool = getPool();
  await pool.query(
    `
    INSERT INTO push_subscriptions (endpoint, p256dh, auth, user_agent)
    VALUES ($1, $2, $3, $4)
    ON CONFLICT (endpoint) DO UPDATE
      SET p256dh = EXCLUDED.p256dh,
          auth = EXCLUDED.auth,
          user_agent = EXCLUDED.user_agent
    `,
    [sub.endpoint, sub.p256dh, sub.auth, userAgent ?? null]
  );
}

export async function deletePushSubscription(endpoint: string): Promise<void> {
  await ensureSchema();
  const pool = getPool();
  await pool.query(`DELETE FROM push_subscriptions WHERE endpoint = $1`, [endpoint]);
}

export async function getAllPushSubscriptions(): Promise<PushSubscriptionRow[]> {
  await ensureSchema();
  const pool = getPool();
  const res = await pool.query(
    `SELECT endpoint, p256dh, auth FROM push_subscriptions`
  );
  return res.rows;
}

export async function getDueReminders(): Promise<MemoryRecord[]> {
  await ensureSchema();
  const pool = getPool();
  const res = await pool.query(
    `
    SELECT id, raw_text, extracted, occurred_at, remind_at, reminded_at, completed_at, created_at, updated_at
    FROM memories
    WHERE remind_at IS NOT NULL
      AND reminded_at IS NULL
      AND completed_at IS NULL
      AND remind_at <= NOW()
    ORDER BY remind_at ASC
    LIMIT 25
    `
  );
  return res.rows.map(mapRow);
}

export async function getUpcomingReminders(): Promise<MemoryRecord[]> {
  await ensureSchema();
  const pool = getPool();
  const res = await pool.query(
    `
    SELECT id, raw_text, extracted, occurred_at, remind_at, reminded_at, completed_at, created_at, updated_at
    FROM memories
    WHERE remind_at IS NOT NULL
      AND completed_at IS NULL
    ORDER BY remind_at ASC
    LIMIT 30
    `
  );
  return res.rows.map(mapRow);
}

export async function completeReminder(id: string): Promise<MemoryRecord | null> {
  await ensureSchema();
  const pool = getPool();
  const res = await pool.query(
    `
    UPDATE memories
    SET completed_at = NOW(),
        reminded_at = COALESCE(reminded_at, NOW()),
        updated_at = NOW()
    WHERE id = $1
    RETURNING id, raw_text, extracted, occurred_at, remind_at, reminded_at, completed_at, created_at, updated_at
    `,
    [id]
  );
  if (res.rowCount === 0) return null;
  return mapRow(res.rows[0]);
}

export async function snoozeReminder(
  id: string,
  newRemindAt: string
): Promise<MemoryRecord | null> {
  await ensureSchema();
  const pool = getPool();
  const res = await pool.query(
    `
    UPDATE memories
    SET remind_at = $2,
        reminded_at = NULL,
        completed_at = NULL,
        updated_at = NOW()
    WHERE id = $1
    RETURNING id, raw_text, extracted, occurred_at, remind_at, reminded_at, completed_at, created_at, updated_at
    `,
    [id, new Date(newRemindAt).toISOString()]
  );
  if (res.rowCount === 0) return null;
  return mapRow(res.rows[0]);
}

export async function markReminderSent(id: string): Promise<void> {
  await ensureSchema();
  const pool = getPool();
  await pool.query(
    `UPDATE memories SET reminded_at = NOW() WHERE id = $1`,
    [id]
  );
}
