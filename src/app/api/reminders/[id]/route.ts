import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import {
  completeReminder,
  isDatabaseConfigured,
  snoozeReminder,
} from "@/lib/db";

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
    const body = (await request.json()) as {
      action?: "complete" | "snooze";
      minutes?: number;
      remind_at?: string;
    };

    if (body.action === "complete") {
      const updated = await completeReminder(id);
      if (!updated) {
        return NextResponse.json({ error: "Promemoria non trovato." }, { status: 404 });
      }
      return NextResponse.json({ reminder: updated });
    }

    if (body.action === "snooze") {
      const targetIso = body.remind_at
        ? new Date(body.remind_at).toISOString()
        : new Date(Date.now() + (body.minutes ?? 60) * 60_000).toISOString();
      const updated = await snoozeReminder(id, targetIso);
      if (!updated) {
        return NextResponse.json({ error: "Promemoria non trovato." }, { status: 404 });
      }
      return NextResponse.json({ reminder: updated });
    }

    return NextResponse.json({ error: "Azione non valida." }, { status: 400 });
  } catch (err) {
    console.error("PATCH /api/reminders/[id] error:", err);
    return NextResponse.json(
      { error: "Errore aggiornamento promemoria" },
      { status: 500 }
    );
  }
}
