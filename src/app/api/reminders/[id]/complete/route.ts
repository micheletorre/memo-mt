import { NextRequest, NextResponse } from "next/server";
import { verifyReminderToken } from "@/lib/auth";
import { completeReminder, isDatabaseConfigured } from "@/lib/db";

function renderHtml(title: string, message: string, success: boolean) {
  const accent = success ? "#2CA568" : "#E11D48";
  return new NextResponse(
    `<!DOCTYPE html>
<html lang="it">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${title} · MEMO·MT</title>
  <style>
    body { margin:0; font-family: 'Segoe UI', system-ui, sans-serif; background:#F4F1EA; color:#1F2421; display:flex; align-items:center; justify-content:center; min-height:100vh; padding:20px; }
    .card { max-width:420px; width:100%; background:#fff; border:1px solid #E5DFD2; border-radius:26px; padding:32px; text-align:center; box-shadow:0 16px 40px -20px rgba(31,36,33,0.14); }
    .badge { display:inline-flex; align-items:center; justify-content:center; width:56px; height:56px; border-radius:18px; background:${accent}; color:#fff; font-size:26px; font-weight:700; margin-bottom:16px; }
    h1 { margin:0 0 10px; font-size:20px; }
    p { margin:0 0 24px; font-size:15px; line-height:1.5; color:#57534E; }
    a { display:inline-block; background:#2CA568; color:#fff; text-decoration:none; font-weight:600; font-size:14px; padding:11px 22px; border-radius:999px; }
  </style>
</head>
<body>
  <div class="card">
    <div class="badge">${success ? "✓" : "!"}</div>
    <h1>${title}</h1>
    <p>${message}</p>
    <a href="https://memo-mt.vercel.app">Apri MEMO·MT</a>
  </div>
</body>
</html>`,
    {
      status: success ? 200 : 403,
      headers: { "Content-Type": "text/html; charset=utf-8" },
    }
  );
}

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const token = request.nextUrl.searchParams.get("token") || "";

  if (!verifyReminderToken(id, token)) {
    return renderHtml(
      "Link non valido",
      "Il link di conferma non è valido o è scaduto.",
      false
    );
  }

  if (!isDatabaseConfigured()) {
    return renderHtml("Errore", "Database non configurato.", false);
  }

  const updated = await completeReminder(id);
  if (!updated) {
    return renderHtml(
      "Promemoria non trovato",
      "Questo promemoria potrebbe essere già stato eliminato.",
      false
    );
  }

  return renderHtml(
    "Promemoria completato!",
    `Hai segnato come FATTO: "${updated.raw_text}"`,
    true
  );
}
