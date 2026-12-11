export type EventType = "move" | "note" | "reminder" | "inventory";

export interface ExtractedItem {
  name: string;
  qty?: number | string | null;
}

export interface ExtractedMetadata {
  short_title?: string;
  items: ExtractedItem[];
  from_location?: string | null;
  to_locations: string[];
  tags: string[];
  event_type: EventType;
  remind_at?: string | null;
}

export interface MemoryRecord {
  id: string;
  raw_text: string;
  occurred_at: string;
  remind_at: string | null;
  reminded_at: string | null;
  completed_at: string | null;
  created_at: string;
  updated_at: string;
  extracted: ExtractedMetadata;
}

export interface SearchSynthesis {
  current_status: string;
  last_event_date: string | null;
  locations: string[];
  source: "ai" | "heuristic";
}

export interface SessionUser {
  email: string;
  name: string;
  picture?: string;
}
