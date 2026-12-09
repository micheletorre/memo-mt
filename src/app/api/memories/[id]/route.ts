import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { deleteMemory, isDatabaseConfigured, updateMemory } from "@/lib/db";
import { extractMemoryMetadata } from "@/lib/ai";

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!isDatabaseConfigured()) {
    return NextResponse.json({ error: "Database non configurato." }, { status: 503 });
  }

  try {
    const { id } = await context.params;
    const body = (await request.json()) as { raw_text?: string };
    const rawText = (body.raw_text ?? "").trim();
    if (!rawText) {
      return NextResponse.json({ error: "Il testo non può essere vuoto." }, { status: 400 });
    }

    const extracted = await extractMemoryMetadata(rawText);
    const updated = await updateMemory(id, rawText, extracted);
    if (!updated) {
      return NextResponse.json({ error: "Nota non trovata." }, { status: 404 });
    }

    return NextResponse.json({ memory: updated });
  } catch (err) {
    console.error("PATCH /api/memories/[id] error:", err);
    return NextResponse.json({ error: "Errore durante l'aggiornamento." }, { status: 500 });
  }
}

export async function DELETE(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!isDatabaseConfigured()) {
    return NextResponse.json({ error: "Database non configurato." }, { status: 503 });
  }

  try {
    const { id } = await context.params;
    const deleted = await deleteMemory(id);
    if (!deleted) {
      return NextResponse.json({ error: "Nota non trovata." }, { status: 404 });
    }
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("DELETE /api/memories/[id] error:", err);
    return NextResponse.json({ error: "Errore durante l'eliminazione." }, { status: 500 });
  }
}
