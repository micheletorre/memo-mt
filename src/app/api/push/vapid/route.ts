import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";

export async function GET() {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const publicKey = process.env.VAPID_PUBLIC_KEY || "";
  if (!publicKey) {
    return NextResponse.json(
      { error: "Notifiche Push non configurate (manca VAPID_PUBLIC_KEY)." },
      { status: 503 }
    );
  }

  return NextResponse.json({ publicKey });
}
