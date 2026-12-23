import "server-only";
import { GoogleGenAI } from "@google/genai";
import type { ExtractedMetadata, MemoryRecord, SearchSynthesis } from "./types";

const MODEL_NAME = "gemini-4-hydrogen";

function getAIClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY;
  if (!apiKey) return null;
  return new GoogleGenAI({ apiKey });
}

function getRomeOffsetMinutes(date: Date): number {
  const romeStr = date.toLocaleString("en-US", { timeZone: "Europe/Rome" });
  const utcStr = date.toLocaleString("en-US", { timeZone: "UTC" });
  return Math.round((new Date(romeStr).getTime() - new Date(utcStr).getTime()) / 60_000);
}

const ITALIAN_NUMBER_WORDS: Record<string, number> = {
  un: 1,
  uno: 1,
  una: 1,
  due: 2,
  tre: 3,
  quattro: 4,
  cinque: 5,
  sei: 6,
  sette: 7,
  otto: 8,
  nove: 9,
  dieci: 10,
  quindici: 15,
  venti: 20,
  trenta: 30,
  quarantacinque: 45,
};

const ITALIAN_MONTHS: Record<string, number> = {
  gennaio: 0,
  febbraio: 1,
  marzo: 2,
  aprile: 3,
  maggio: 4,
  giugno: 5,
  luglio: 6,
  agosto: 7,
  settembre: 8,
  ottobre: 9,
  novembre: 10,
  dicembre: 11,
};

function buildRomeDate(
  year: number,
  monthZeroBased: number,
  day: number,
  hour: number,
  minute: number
): Date {
  const probe = new Date(Date.UTC(year, monthZeroBased, day, hour, minute, 0, 0));
  const offsetMin = getRomeOffsetMinutes(probe);
  return new Date(probe.getTime() - offsetMin * 60_000);
}

function parseItalianReminder(rawText: string): string | null {
  const lower = rawText.toLowerCase();
  const hasReminderIntent = /\b(ricordami|ricordarmi|promemoria|avvisami|ricorda|notificami|sveglia)\b/.test(lower);

  // 0. "tra/fra mezz'ora" or "mezza ora"
  if (/\b(?:tra|fra)\s+(?:mezz'ora|mezza\s+ora)\b/.test(lower)) {
    return new Date(Date.now() + 30 * 60_000).toISOString();
  }

  // 1. "tra/fra <number or Italian word> minuti/ore"
  const relMatch = lower.match(
    /\b(?:tra|fra)\s+(\d+|un|uno|una|due|tre|quattro|cinque|sei|sette|otto|nove|dieci|quindici|venti|trenta|quarantacinque)\s+(minut[oi]|or[ae])\b/
  );
  if (relMatch) {
    const token = relMatch[1];
    const qty = token in ITALIAN_NUMBER_WORDS ? ITALIAN_NUMBER_WORDS[token] : Number(token);
    if (Number.isFinite(qty) && qty > 0) {
      const ms = relMatch[2].startsWith("or") ? qty * 3_600_000 : qty * 60_000;
      return new Date(Date.now() + ms).toISOString();
    }
  }

  // Optional time "alle HH[:.,]MM"
  const timeMatch = lower.match(/\b(?:(oggi|domani)\s+)?alle\s+(\d{1,2})(?:[:.,](\d{2}))?\b/);
  const explicitHour = timeMatch ? Number(timeMatch[2]) : null;
  const explicitMinute = timeMatch?.[3] ? Number(timeMatch[3]) : 0;

  // 2. Explicit Italian date: "29 dicembre" or "15 gennaio 2027" or "29/12"
  const monthPattern = Object.keys(ITALIAN_MONTHS).join("|");
  const textDateMatch = lower.match(
    new RegExp(`\\b(\\d{1,2})\\s+(${monthPattern})(?:\\s+(\\d{4}))?\\b`)
  );
  const slashDateMatch = lower.match(/\b(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?\b/);

  if ((textDateMatch || slashDateMatch) && hasReminderIntent) {
    const now = new Date();
    const offsetMin = getRomeOffsetMinutes(now);
    const romeNow = new Date(now.getTime() + offsetMin * 60_000);
    const currentYear = romeNow.getUTCFullYear();

    let day = 1;
    let month = 0;
    let year = currentYear;
    let hasExplicitYear = false;

    if (textDateMatch) {
      day = Number(textDateMatch[1]);
      month = ITALIAN_MONTHS[textDateMatch[2]];
      if (textDateMatch[3]) {
        year = Number(textDateMatch[3]);
        hasExplicitYear = true;
      }
    } else if (slashDateMatch) {
      day = Number(slashDateMatch[1]);
      month = Number(slashDateMatch[2]) - 1;
      if (slashDateMatch[3]) {
        year = slashDateMatch[3].length === 2 ? 2000 + Number(slashDateMatch[3]) : Number(slashDateMatch[3]);
        hasExplicitYear = true;
      }
    }

    if (day >= 1 && day <= 31 && month >= 0 && month <= 11) {
      const h = explicitHour !== null && explicitHour <= 23 ? explicitHour : 9;
      const m = explicitMinute <= 59 ? explicitMinute : 0;
      let target = buildRomeDate(year, month, day, h, m);
      if (!hasExplicitYear && target.getTime() <= now.getTime()) {
        target = buildRomeDate(year + 1, month, day, h, m);
      }

      // Adjust if user asked for "il giorno prima" or "qualche giorno prima"
      if (/\b(?:il\s+)?giorno\s+prima\b/.test(lower)) {
        target = new Date(target.getTime() - 86_400_000);
      } else if (/\bqualche\s+giorno\s+prima\b/.test(lower)) {
        target = new Date(target.getTime() - 3 * 86_400_000);
      }
      return target.toISOString();
    }
  }

  // 3. "(oggi|domani) alle HH[:.,]MM" or "alle HH[:.,]MM" (when reminder intent is present)
  if (timeMatch && (hasReminderIntent || timeMatch[1])) {
    const dayWord = timeMatch[1];
    const hour = Number(timeMatch[2]);
    const minute = timeMatch[3] ? Number(timeMatch[3]) : 0;
    if (hour >= 0 && hour <= 23 && minute >= 0 && minute <= 59) {
      const now = new Date();
      const offsetMin = getRomeOffsetMinutes(now);
      const romeNow = new Date(now.getTime() + offsetMin * 60_000);

      const targetUtcMs = Date.UTC(
        romeNow.getUTCFullYear(),
        romeNow.getUTCMonth(),
        romeNow.getUTCDate() + (dayWord === "domani" ? 1 : 0),
        hour,
        minute,
        0,
        0
      );
      let finalDate = new Date(targetUtcMs - offsetMin * 60_000);
      // If "alle HH:MM" without "oggi" is already past today, schedule for tomorrow
      if (!dayWord && finalDate.getTime() <= now.getTime()) {
        finalDate = new Date(finalDate.getTime() + 86_400_000);
      }
      return finalDate.toISOString();
    }
  }

  return null;
}

export function heuristicExtract(rawText: string): ExtractedMetadata {
  const lower = rawText.toLowerCase();
  const remindAt = parseItalianReminder(rawText);
  const isReminder = Boolean(remindAt) || /\b(ricordami|promemoria|avvisami|notificami|sveglia)\b/.test(lower);
  const isMove =
    !isReminder &&
    /\b(prendo|preso|sposto|spostato|spostate|spostati|porto|portato|portate|portati|destinat[oaie]|messo|mess[aei]|riportat[oaie])\b/.test(
      lower
    );

  // Simple heuristic for "dalla X ... destinate a Y e Z"
  let fromLocation: string | null = null;
  const toLocations: string[] = [];

  if (isMove) {
    const fromMatch = rawText.match(/\b(?:da|dalla|dal|dallo|dall')\s+([A-Za-zÀ-ÿ0-9\s]{2,28}?)(?=\s+\d|\s*,|\s+per|\s+a\b|\s+in\b|\s+destinat|$)/i);
    if (fromMatch?.[1]) {
      fromLocation = fromMatch[1].trim();
    }

    const destMatch = rawText.match(/\b(?:destinat[oaie]\s+a|in|verso|a)\s+([A-Za-zÀ-ÿ0-9\s,]+)$/i);
    if (destMatch?.[1]) {
      const parts = destMatch[1]
        .split(/\s*(?:,|\be\b)\s*/i)
        .map((s) => s.trim())
        .filter((s) => s.length > 1 && s.length < 40);
      toLocations.push(...parts);
    }
  }

  return {
    short_title: rawText.slice(0, 56).trim() + (rawText.length > 56 ? "…" : ""),
    items: [],
    from_location: fromLocation,
    to_locations: toLocations,
    tags: isReminder ? ["promemoria"] : isMove ? ["spostamento"] : ["nota"],
    event_type: isReminder ? "reminder" : isMove ? "move" : "note",
    remind_at: remindAt,
  };
}

export async function extractMemoryMetadata(rawText: string): Promise<ExtractedMetadata> {
  const ai = getAIClient();
  if (!ai) {
    return heuristicExtract(rawText);
  }

  try {
    const nowRome = new Intl.DateTimeFormat("sv-SE", {
      timeZone: "Europe/Rome",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    }).format(new Date());

    const response = await ai.interactions.create({
      model: MODEL_NAME,
      input: `Analizza questa nota personale in italiano ed estrai le entità strutturate.
Data/ora attuale (fuso Europe/Rome): ${nowRome}
Nota: "${rawText}"

Regole:
- short_title: titolo breve (3-7 parole) che riassume l'evento.
- items: elenco di oggetti/cose menzionate con eventuale quantità (es. { "name": "sedie pieghevoli", "qty": 3 }).
- from_location: luogo di partenza/origine se presente, altrimenti null.
- to_locations: array di luoghi di destinazione o posizione attuale se presenti.
- tags: 1-4 tag brevi in italiano (es. "spostamento", "magazzino", "arredo", "nota").
- event_type: "move" se è uno spostamento di oggetti, "inventory" se descrive dove si trova qualcosa, "reminder" se è un promemoria o richiede di ricordare qualcosa in futuro, altrimenti "note".
- remind_at: se la nota chiede di ricordare qualcosa in una data/ora futura (es. "domani alle 15", "tra 2 ore", "venerdì alle 9:30"), calcola il timestamp ISO 8601 con fuso orario (es. "2026-12-10T15:00:00+01:00"), altrimenti null.`,
      response_format: {
        type: "text",
        mime_type: "application/json",
        schema: {
          type: "object",
          properties: {
            short_title: { type: "string" },
            items: {
              type: "array",
              items: {
                type: "object",
                properties: {
                  name: { type: "string" },
                  qty: { type: "string" },
                },
                required: ["name"],
              },
            },
            from_location: { type: "string", nullable: true },
            to_locations: {
              type: "array",
              items: { type: "string" },
            },
            tags: {
              type: "array",
              items: { type: "string" },
            },
            event_type: {
              type: "string",
              enum: ["move", "note", "reminder", "inventory"],
            },
            remind_at: { type: "string", nullable: true },
          },
          required: ["short_title", "items", "to_locations", "tags", "event_type"],
        },
      },
    });

    const text = response.output_text;
    if (!text) return heuristicExtract(rawText);
    const parsed = JSON.parse(text) as Partial<ExtractedMetadata>;
    return {
      short_title: parsed.short_title || rawText.slice(0, 56),
      items: Array.isArray(parsed.items) ? parsed.items : [],
      from_location: parsed.from_location ?? null,
      to_locations: Array.isArray(parsed.to_locations) ? parsed.to_locations : [],
      tags: Array.isArray(parsed.tags) ? parsed.tags : ["nota"],
      event_type: parsed.event_type || "note",
      remind_at: parsed.remind_at ?? null,
    };
  } catch (err) {
    console.warn("Gemini extraction fallback:", err);
    return heuristicExtract(rawText);
  }
}

export async function synthesizeSearchAnswer(
  query: string,
  memories: MemoryRecord[]
): Promise<SearchSynthesis | null> {
  if (memories.length === 0) return null;

  const latest = memories[0];
  const fallbackLocations = [
    ...(latest.extracted?.to_locations ?? []),
    ...(latest.extracted?.from_location ? [latest.extracted.from_location] : []),
  ];

  const ai = getAIClient();
  if (!ai) {
    const formattedDate = new Intl.DateTimeFormat("it-IT", {
      dateStyle: "medium",
      timeStyle: "short",
      timeZone: "Europe/Rome",
    }).format(new Date(latest.occurred_at));

    return {
      current_status: `Ultimo appunto registrato (${formattedDate}): "${latest.raw_text}"`,
      last_event_date: latest.occurred_at,
      locations: Array.from(new Set(fallbackLocations)),
      source: "heuristic",
    };
  }

  try {
    const timelineText = memories
      .slice(0, 12)
      .map((m) => {
        const dt = new Intl.DateTimeFormat("it-IT", {
          dateStyle: "short",
          timeStyle: "short",
          timeZone: "Europe/Rome",
        }).format(new Date(m.occurred_at));
        return `- [${dt}] ${m.raw_text}`;
      })
      .join("\n");

    const response = await ai.interactions.create({
      model: MODEL_NAME,
      input: `L'utente cerca nel suo archivio personale: "${query}".
Ecco le note pertinenti in ordine cronologico (dalla più recente alla più vecchia):
${timelineText}

Rispondi in italiano in modo sintetico, chiaro e pratico (massimo 2-3 frasi): indica DOVE si trova/trovano attualmente le cose cercate (se deducibile) e QUANDO è accaduto l'evento più recente (e eventuali movimenti precedenti rilevanti).`,
      response_format: {
        type: "text",
        mime_type: "application/json",
        schema: {
          type: "object",
          properties: {
            current_status: { type: "string" },
            locations: {
              type: "array",
              items: { type: "string" },
            },
          },
          required: ["current_status", "locations"],
        },
      },
    });

    const text = response.output_text;
    if (!text) throw new Error("Empty AI synthesis");
    const parsed = JSON.parse(text) as { current_status: string; locations: string[] };
    return {
      current_status: parsed.current_status,
      last_event_date: latest.occurred_at,
      locations: Array.isArray(parsed.locations) ? parsed.locations : fallbackLocations,
      source: "ai",
    };
  } catch (err) {
    console.warn("Gemini synthesis fallback:", err);
    return {
      current_status: `Ultimo appunto: "${latest.raw_text}"`,
      last_event_date: latest.occurred_at,
      locations: Array.from(new Set(fallbackLocations)),
      source: "heuristic",
    };
  }
}

export async function cleanVoiceTranscript(rawTranscript: string): Promise<string> {
  const trimmed = rawTranscript.trim();
  if (!trimmed) return trimmed;

  const ai = getAIClient();
  if (!ai) return trimmed;

  try {
    const response = await ai.interactions.create({
      model: MODEL_NAME,
      input: `Sei un correttore di trascrizioni vocali in italiano.
Testo dettato: "${trimmed}"

Compito:
- Correggi errori tipici del riconoscimento vocale (es. parole attaccate o spezzate male come "semifissa" -> "se mi fissa", omofoni sbagliati, accenti mancanti, punteggiatura di base e maiuscole).
- Mantieni fedelmente il significato, i numeri, le date e i nomi propri o luoghi (anche sigle come "cantina Au").
- Restituisci SOLO il testo corretto, senza virgolette e senza spiegazioni.`,
    });

    const cleaned = response.output_text?.trim();
    return cleaned && cleaned.length > 0 ? cleaned : trimmed;
  } catch (err) {
    console.warn("Gemini voice cleanup fallback:", err);
    return trimmed;
  }
}

export async function generateEmbedding(text: string): Promise<number[] | null> {
  const clean = text.trim();
  if (!clean) return null;

  const ai = getAIClient();
  if (!ai) return null;

  try {
    const res = await ai.models.embedContent({
      model: "gemini-embedding-001",
      contents: clean,
      config: { outputDimensionality: 768 },
    });
    const values = res.embeddings?.[0]?.values;
    return Array.isArray(values) && values.length === 768 ? values : null;
  } catch (err) {
    console.warn("Gemini embedding fallback:", err);
    return null;
  }
}

export async function extractTextFromImage(
  base64Data: string,
  mimeType: string,
  caption?: string
): Promise<string> {
  const ai = getAIClient();
  if (!ai) {
    throw new Error("GEMINI_API_KEY non configurata per la lettura foto.");
  }

  const prompt = caption?.trim()
    ? `L'utente ha scattato o caricato questa foto con la nota: "${caption.trim()}".
Leggi tutto il testo visibile nell'immagine (etichette, ricevute, codici, appunti, cartelli) e descrivi brevemente cosa/dove si vede.
Restituisci un singolo appunto chiaro e completo in italiano (massimo 3-4 frasi) che unisca la nota dell'utente e le informazioni lette dalla foto.`
    : `Leggi tutto il testo visibile in questa immagine (etichette, ricevute, codici, appunti, cartelli) e descrivi brevemente gli oggetti o il luogo visibili.
Restituisci un singolo appunto chiaro e ricercabile in italiano (massimo 3-4 frasi), pronto per essere archiviato.`;

  const response = await ai.interactions.create({
    model: MODEL_NAME,
    input: [
      { type: "text", text: prompt },
      { type: "image", data: base64Data, mime_type: mimeType },
    ],
  });

  const text = response.output_text?.trim();
  if (!text) {
    throw new Error("Impossibile estrarre testo dall'immagine.");
  }
  return text;
}
