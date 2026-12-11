import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { getUpcomingReminders, isDatabaseConfigured } from "@/lib/db";

export async function GET() {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!isDatabaseConfigured()) {
    return NextResponse.json({ reminders: [] });
  }

  try {
    const reminders = await getUpcomingReminders();
    return NextResponse.json({ reminders });
  } catch (err) {
    console.error("GET /api/reminders error:", err);
    return NextResponse.json(
      { error: "Errore caricamento promemoria" },
      { status: 500 }
    );
  }
}
