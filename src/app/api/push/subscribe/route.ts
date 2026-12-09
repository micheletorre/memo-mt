import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import {
  deletePushSubscription,
  isDatabaseConfigured,
  savePushSubscription,
} from "@/lib/db";

export async function POST(request: NextRequest) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!isDatabaseConfigured()) {
    return NextResponse.json({ error: "Database non configurato." }, { status: 503 });
  }

  try {
    const body = (await request.json()) as {
      endpoint?: string;
      keys?: { p256dh?: string; auth?: string };
    };

    if (!body.endpoint || !body.keys?.p256dh || !body.keys?.auth) {
      return NextResponse.json(
        { error: "Sottoscrizione Push non valida." },
        { status: 400 }
      );
    }

    await savePushSubscription(
      {
        endpoint: body.endpoint,
        p256dh: body.keys.p256dh,
        auth: body.keys.auth,
      },
      request.headers.get("user-agent") ?? undefined
    );

    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("POST /api/push/subscribe error:", err);
    return NextResponse.json(
      { error: "Errore nel salvataggio della sottoscrizione." },
      { status: 500 }
    );
  }
}

export async function DELETE(request: NextRequest) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!isDatabaseConfigured()) {
    return NextResponse.json({ error: "Database non configurato." }, { status: 503 });
  }

  try {
    const body = (await request.json()) as { endpoint?: string };
    if (body.endpoint) {
      await deletePushSubscription(body.endpoint);
    }
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("DELETE /api/push/subscribe error:", err);
    return NextResponse.json(
      { error: "Errore durante la disattivazione." },
      { status: 500 }
    );
  }
}
