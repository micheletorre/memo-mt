import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { broadcastPushNotification } from "@/lib/push";

export async function POST() {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const result = await broadcastPushNotification({
    title: "MEMO·MT · Notifiche attive",
    body: "Perfetto! Riceverai qui i tuoi promemoria su PC e Smartphone.",
    url: "/",
    tag: "memo-mt-test",
  });

  return NextResponse.json({ ok: true, ...result });
}
