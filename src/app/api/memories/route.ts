import { NextRequest, NextResponse, after } from "next/server";
import { getSession } from "@/lib/auth";
import {
  createMemory,
  enrichMemoryMetadata,
  isDatabaseConfigured,
  searchMemories,
} from "@/lib/db";
import {
  extractMemoryMetadata,
  generateEmbedding,
  heuristicExtract,
  synthesizeSearchAnswer,
} from "@/lib/ai";

export async function GET(request: NextRequest) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  if (!isDatabaseConfigured()) {
    return NextResponse.json(
      {
        error: "Database non configurato (manca DATABASE_URL).",
        memories: [],
        locations: [],
        totalCount: 0,
        synthesis: null,
      },
      { status: 503 }
    );
  }

  try {
    const { searchParams } = request.nextUrl;
    const query = searchParams.get("q") ?? "";
    const location = searchParams.get("location") ?? "";
    const synthesize = searchParams.get("synthesize") === "1";
    const limitParam = Number(searchParams.get("limit") ?? "50");

    const queryEmbedding = query.trim() ? await generateEmbedding(query.trim()) : null;

    const result = await searchMemories({
      query,
      location,
      limit: Number.isFinite(limitParam) ? limitParam : 50,
      queryEmbedding,
    });

    const synthesis =
      synthesize && query.trim().length > 0 && result.memories.length > 0
        ? await synthesizeSearchAnswer(query.trim(), result.memories)
        : null;

    return NextResponse.json({
      ...result,
      synthesis,
    });
  } catch (err) {
    console.error("GET /api/memories error:", err);
    return NextResponse.json(
      { error: "Errore nel recupero delle note." },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  if (!isDatabaseConfigured()) {
    return NextResponse.json(
      { error: "Database non configurato (manca DATABASE_URL)." },
      { status: 503 }
    );
  }

  try {
    const body = (await request.json()) as {
      raw_text?: string;
      occurred_at?: string;
      remind_at?: string | null;
    };

    const rawText = (body.raw_text ?? "").trim();
    if (!rawText) {
      return NextResponse.json(
        { error: "Inserisci un testo prima di salvare." },
        { status: 400 }
      );
    }

    const fastExtracted = heuristicExtract(rawText);
    const effectiveRemindAt = body.remind_at ?? fastExtracted.remind_at ?? null;
    const created = await createMemory(
      rawText,
      fastExtracted,
      body.occurred_at,
      effectiveRemindAt
    );

    // Enrich with Gemini AI + pgvector embedding in the background after sending the instant response
    after(async () => {
      try {
        const [aiExtracted, embedding] = await Promise.all([
          extractMemoryMetadata(rawText),
          generateEmbedding(rawText),
        ]);
        await enrichMemoryMetadata(
          created.id,
          rawText,
          aiExtracted,
          body.remind_at ?? aiExtracted.remind_at ?? null,
          embedding,
          !body.remind_at
        );
      } catch (bgErr) {
        console.warn("Background AI enrichment failed:", bgErr);
      }
    });

    return NextResponse.json({ memory: created }, { status: 201 });
  } catch (err) {
    console.error("POST /api/memories error:", err);
    return NextResponse.json(
      { error: "Errore nel salvataggio della nota." },
      { status: 500 }
    );
  }
}
