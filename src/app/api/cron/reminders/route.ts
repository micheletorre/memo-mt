import { NextRequest, NextResponse } from "next/server";
import {
  getDueReminders,
  isDatabaseConfigured,
  markReminderSent,
} from "@/lib/db";
import { broadcastPushNotification } from "@/lib/push";

function isAuthorized(request: NextRequest): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false;
  const authHeader = request.headers.get("authorization");
  if (authHeader === `Bearer ${secret}`) return true;
  const querySecret = request.nextUrl.searchParams.get("secret");
  return querySecret === secret;
}

async function handleCron(request: NextRequest) {
  if (!isAuthorized(request)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!isDatabaseConfigured()) {
    return NextResponse.json({ error: "Database unconfigured" }, { status: 503 });
  }

  const due = await getDueReminders();
  let notified = 0;

  for (const reminder of due) {
    const title = reminder.extracted?.short_title
      ? `🔔 Promemoria: ${reminder.extracted.short_title}`
      : "🔔 Promemoria MEMO·MT";

    const res = await broadcastPushNotification({
      title,
      body: reminder.raw_text,
      url: "/",
      tag: `reminder-${reminder.id}`,
    });

    if (res.sent > 0 || res.failed === 0) {
      await markReminderSent(reminder.id);
      notified += 1;
    }
  }

  return NextResponse.json({
    ok: true,
    checked: due.length,
    notified,
  });
}

export async function GET(request: NextRequest) {
  return handleCron(request);
}

export async function POST(request: NextRequest) {
  return handleCron(request);
}
