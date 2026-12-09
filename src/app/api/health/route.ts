import { NextResponse } from "next/server";
import { getPool, isDatabaseConfigured } from "@/lib/db";

export async function GET() {
  if (!isDatabaseConfigured()) {
    return NextResponse.json({ ok: false, db: "unconfigured" }, { status: 503 });
  }

  try {
    const pool = getPool();
    await pool.query("SELECT 1");
    return NextResponse.json({ ok: true, db: "connected" });
  } catch {
    return NextResponse.json({ ok: false, db: "error" }, { status: 500 });
  }
}
