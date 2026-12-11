import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { extractTextFromImage } from "@/lib/ai";

export async function POST(request: NextRequest) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = (await request.json()) as {
      imageBase64?: string;
      mimeType?: string;
      note?: string;
    };

    if (!body.imageBase64 || !body.mimeType) {
      return NextResponse.json(
        { error: "Immagine mancante o formato non valido." },
        { status: 400 }
      );
    }

    const text = await extractTextFromImage(
      body.imageBase64,
      body.mimeType,
      body.note
    );

    return NextResponse.json({ text });
  } catch (err) {
    console.error("POST /api/memories/ocr error:", err);
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Errore nella lettura della foto.",
      },
      { status: 500 }
    );
  }
}
