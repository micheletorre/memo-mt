import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { cleanVoiceTranscript } from "@/lib/ai";

export async function POST(request: NextRequest) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = (await request.json()) as { text?: string };
    const raw = (body.text ?? "").trim();
    if (!raw) {
      return NextResponse.json({ text: "" });
    }
    const cleaned = await cleanVoiceTranscript(raw);
    return NextResponse.json({ text: cleaned });
  } catch (err) {
    console.error("POST /api/voice/cleanup error:", err);
    return NextResponse.json({ error: "Errore correzione testo" }, { status: 500 });
  }
}
