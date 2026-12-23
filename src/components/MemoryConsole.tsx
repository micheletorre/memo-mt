"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { AnimatePresence, motion } from "framer-motion";
import {
  ArrowRight,
  Bell,
  BellOff,
  BellRing,
  CalendarClock,
  Camera,
  Check,
  Clock,
  Edit3,
  Hash,
  Loader2,
  LogOut,
  MapPin,
  Mic,
  MicOff,
  Moon,
  Package,
  Plus,
  Search,
  Sparkles,
  Sun,
  Trash2,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import type { EventType, MemoryRecord, SearchSynthesis, SessionUser } from "@/lib/types";
import { playArchiveSound } from "@/lib/sound";
import TalkingFaceIcon, { type TalkingFaceState } from "./TalkingFaceIcon";

interface MemoryConsoleProps {
  user: SessionUser;
  initialMemories: MemoryRecord[];
  initialLocations: string[];
  initialTotalCount: number;
  initialUpcomingCount: number;
  initialSharedText?: string;
  dbConfigured: boolean;
}

interface SpeechRecognitionEventLike {
  results: ArrayLike<ArrayLike<{ transcript: string }>>;
}

interface SpeechRecognitionLike {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  onresult: ((ev: SpeechRecognitionEventLike) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

const EVENT_LABELS: Record<
  string,
  { label: string; darkColor: string; lightColor: string }
> = {
  move: {
    label: "Spostamento",
    darkColor: "bg-[#466CE3]/20 text-[#93B4FF] border-[#466CE3]/40",
    lightColor: "bg-[#EEF2FF] text-[#3557C7] border-[#C7D2FE]",
  },
  inventory: {
    label: "Posizione",
    darkColor: "bg-[#2CA568]/20 text-[#6EE7B7] border-[#2CA568]/40",
    lightColor: "bg-[#ECFDF5] text-[#1E7A4D] border-[#A7F3D0]",
  },
  reminder: {
    label: "Promemoria",
    darkColor: "bg-[#E2AD44]/20 text-[#FCD34D] border-[#E2AD44]/40",
    lightColor: "bg-[#FEF7E6] text-[#9A6B13] border-[#FDE68A]",
  },
  note: {
    label: "Appunto",
    darkColor: "bg-stone-700/60 text-stone-200 border-stone-600",
    lightColor: "bg-[#F4F1EA] text-[#3F4540] border-[#DED8CA]",
  },
};

function formatDateTime(iso: string): { full: string; relative: string } {
  const date = new Date(iso);
  const full = new Intl.DateTimeFormat("it-IT", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);

  const diffMs = Date.now() - date.getTime();
  const diffMin = Math.floor(diffMs / 60_000);
  let relative = "adesso";
  if (diffMin >= 1 && diffMin < 60) relative = `${diffMin} min fa`;
  else if (diffMin >= 60 && diffMin < 1440) {
    const h = Math.floor(diffMin / 60);
    relative = `${h} ${h === 1 ? "ora" : "ore"} fa`;
  } else if (diffMin >= 1440) {
    const d = Math.floor(diffMin / 1440);
    relative = `${d} ${d === 1 ? "giorno" : "giorni"} fa`;
  }
  return { full, relative };
}

function urlBase64ToUint8Array(base64String: string): Uint8Array<ArrayBuffer> {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const rawData = window.atob(base64);
  const buffer = new ArrayBuffer(rawData.length);
  const outputArray = new Uint8Array(buffer);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

function HighlightText({
  text,
  query,
  isLight = false,
}: {
  text: string;
  query: string;
  isLight?: boolean;
}) {
  const clean = query.trim();
  if (!clean) return <>{text}</>;
  const words = clean
    .split(/\s+/)
    .filter((w) => w.length > 1)
    .map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  if (words.length === 0) return <>{text}</>;

  const regex = new RegExp(`(${words.join("|")})`, "gi");
  const parts = text.split(regex);
  return (
    <>
      {parts.map((part, idx) =>
        regex.test(part) ? (
          <mark
            key={idx}
            className={`rounded px-1 py-0.5 ring-1 ${
              isLight
                ? "bg-sky-200/80 text-sky-950 ring-sky-400/50"
                : "bg-cyan-400/20 text-cyan-200 ring-cyan-400/30"
            }`}
          >
            {part}
          </mark>
        ) : (
          <React.Fragment key={idx}>{part}</React.Fragment>
        )
      )}
    </>
  );
}

export default function MemoryConsole({
  user,
  initialMemories,
  initialLocations,
  initialTotalCount,
  initialUpcomingCount,
  initialSharedText = "",
  dbConfigured,
}: MemoryConsoleProps) {
  const [memories, setMemories] = useState<MemoryRecord[]>(initialMemories);
  const [locations, setLocations] = useState<string[]>(initialLocations);
  const [totalCount, setTotalCount] = useState<number>(initialTotalCount);
  const [upcomingCount, setUpcomingCount] = useState<number>(initialUpcomingCount);

  const [input, setInput] = useState(initialSharedText);
  const [selectedLocation, setSelectedLocation] = useState<string>("");
  const [synthesis, setSynthesis] = useState<SearchSynthesis | null>(null);

  const [isSearching, setIsSearching] = useState(false);
  const [isSynthesizing, setIsSynthesizing] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingText, setEditingText] = useState("");
  const [isUpdatingId, setIsUpdatingId] = useState<string | null>(null);
  const [justUpdatedId, setJustUpdatedId] = useState<string | null>(null);
  const [isListening, setIsListening] = useState(false);
  const [isCleaningVoice, setIsCleaningVoice] = useState(false);
  const [showDatePicker, setShowDatePicker] = useState(false);
  const [customDate, setCustomDate] = useState("");
  const [showAllArchive, setShowAllArchive] = useState(false);
  const [showLocations, setShowLocations] = useState(false);
  const [justArchived, setJustArchived] = useState<MemoryRecord | null>(null);
  const [spotlight, setSpotlight] = useState<{ x: number; y: number } | null>(null);
  const [isReminderMode, setIsReminderMode] = useState(false);
  const [pushStatus, setPushStatus] = useState<
    "unsupported" | "idle" | "subscribed" | "denied" | "loading"
  >("idle");
  const [theme, setTheme] = useState<"dark" | "light">("light");
  const [isLaunching, setIsLaunching] = useState(true);
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [actionWave, setActionWave] = useState<{ id: number; type: EventType } | null>(null);
  const [avatarBounce, setAvatarBounce] = useState(false);
  const [mode, setMode] = useState<"write" | "search">("write");
  const [showUpcoming, setShowUpcoming] = useState(false);
  const [upcomingReminders, setUpcomingReminders] = useState<MemoryRecord[]>([]);
  const [isLoadingUpcoming, setIsLoadingUpcoming] = useState(false);
  const [isReadingPhoto, setIsReadingPhoto] = useState(false);

  const inputRef = useRef<HTMLTextAreaElement>(null);
  const photoInputRef = useRef<HTMLInputElement>(null);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const voiceTranscriptRef = useRef<string>("");
  const router = useRouter();

  const showToast = useCallback((msg: string) => {
    setToastMsg(msg);
    setTimeout(() => setToastMsg(null), 3200);
  }, []);

  // Auto-finish launch motion sequence
  useEffect(() => {
    if (!isLaunching) return;
    const t = setTimeout(() => setIsLaunching(false), 1550);
    return () => clearTimeout(t);
  }, [isLaunching]);

  // Keyboard shortcut Ctrl+K / Cmd+K switches to Search mode
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setMode("search");
        setTimeout(() => inputRef.current?.focus(), 0);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  // Load saved theme & sound preferences
  useEffect(() => {
    let active = true;
    Promise.resolve().then(() => {
      if (!active) return;
      const saved = window.localStorage.getItem("memo-theme");
      if (saved === "light" || saved === "dark") {
        setTheme(saved);
      }
      const savedSound = window.localStorage.getItem("memo-sound");
      if (savedSound === "off") {
        setSoundEnabled(false);
      }
    });
    return () => {
      active = false;
    };
  }, []);

  const toggleSound = () => {
    setSoundEnabled((prev) => {
      const next = !prev;
      window.localStorage.setItem("memo-sound", next ? "on" : "off");
      return next;
    });
  };

  const toggleTheme = () => {
    setTheme((prev) => {
      const next = prev === "dark" ? "light" : "dark";
      window.localStorage.setItem("memo-theme", next);
      return next;
    });
  };

  // Check Web Push subscription status on mount
  useEffect(() => {
    let active = true;
    async function initPush() {
      if (
        typeof window === "undefined" ||
        !("serviceWorker" in navigator) ||
        !("PushManager" in window) ||
        !("Notification" in window)
      ) {
        if (active) setPushStatus("unsupported");
        return;
      }
      if (Notification.permission === "denied") {
        if (active) setPushStatus("denied");
        return;
      }
      try {
        const reg = await navigator.serviceWorker.register("/sw.js");
        const sub = await reg.pushManager.getSubscription();
        if (active) setPushStatus(sub ? "subscribed" : "idle");
      } catch {
        if (active) setPushStatus("idle");
      }
    }
    void initPush();
    return () => {
      active = false;
    };
  }, []);

  const handleTogglePush = async () => {
    if (pushStatus === "unsupported" || pushStatus === "loading") return;
    if (pushStatus === "denied") {
      setErrorMsg("Notifiche bloccate dal browser: abilitale dalle impostazioni del sito.");
      return;
    }

    if (pushStatus === "subscribed") {
      setPushStatus("loading");
      try {
        const res = await fetch("/api/push/test", { method: "POST" });
        if (res.ok) showToast("Notifica di prova inviata!");
      } finally {
        setPushStatus("subscribed");
      }
      return;
    }

    setPushStatus("loading");
    setErrorMsg(null);
    try {
      const perm = await Notification.requestPermission();
      if (perm !== "granted") {
        setPushStatus(perm === "denied" ? "denied" : "idle");
        return;
      }
      const vapidRes = await fetch("/api/push/vapid");
      const vapidData = (await vapidRes.json()) as { publicKey?: string; error?: string };
      if (!vapidRes.ok || !vapidData.publicKey) {
        throw new Error(vapidData.error || "Chiave VAPID non configurata.");
      }

      const reg = await navigator.serviceWorker.register("/sw.js");
      await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(vapidData.publicKey),
      });

      const saveRes = await fetch("/api/push/subscribe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(sub.toJSON()),
      });
      if (!saveRes.ok) {
        throw new Error("Impossibile registrare il dispositivo.");
      }

      setPushStatus("subscribed");
      showToast("Notifiche Push attivate su questo dispositivo!");
      await fetch("/api/push/test", { method: "POST" });
    } catch (err) {
      setPushStatus("idle");
      setErrorMsg(err instanceof Error ? err.message : "Errore attivazione notifiche");
    }
  };

  const fetchMemories = useCallback(
    async (q: string, loc: string, withSynthesis = false) => {
      if (!dbConfigured) return;
      if (withSynthesis) setIsSynthesizing(true);
      else setIsSearching(true);
      setErrorMsg(null);

      try {
        const params = new URLSearchParams();
        if (q.trim()) params.set("q", q.trim());
        if (loc.trim()) params.set("location", loc.trim());
        if (withSynthesis && q.trim()) params.set("synthesize", "1");

        const res = await fetch(`/api/memories?${params.toString()}`, {
          cache: "no-store",
        });
        const data = await res.json();
        if (!res.ok) {
          throw new Error(data.error || "Errore di caricamento");
        }
        setMemories(data.memories ?? []);
        setLocations(data.locations ?? []);
        setTotalCount(data.totalCount ?? 0);
        setSynthesis(data.synthesis ?? null);
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : "Errore imprevisto");
      } finally {
        setIsSearching(false);
        setIsSynthesizing(false);
      }
    },
    [dbConfigured]
  );

  // Debounced live search ONLY when in search mode or browsing/filtering
  useEffect(() => {
    if (!dbConfigured) return;
    if (mode !== "search" && !selectedLocation && !showAllArchive) return;

    const trimmed = mode === "search" ? input.trim() : "";
    const timer = setTimeout(() => {
      if (trimmed.length === 0) {
        setSynthesis(null);
      }
      void fetchMemories(trimmed, selectedLocation, false);
    }, 200);

    return () => clearTimeout(timer);
  }, [input, mode, selectedLocation, showAllArchive, dbConfigured, fetchMemories]);

  const handleSave = async (textOverride?: string) => {
    const raw = (textOverride ?? input).trim();
    if (!raw || isSaving) return;

    setIsSaving(true);
    setErrorMsg(null);
    try {
      const payload: {
        raw_text: string;
        occurred_at?: string;
        remind_at?: string | null;
      } = { raw_text: raw };
      if (!textOverride && customDate) {
        const parsed = new Date(customDate);
        if (!Number.isNaN(parsed.getTime())) {
          if (isReminderMode) {
            payload.remind_at = parsed.toISOString();
          } else {
            payload.occurred_at = parsed.toISOString();
          }
        }
      }
      const res = await fetch("/api/memories", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Impossibile salvare la nota");
      }
      const created = data.memory as MemoryRecord;
      const evType: EventType = created.extracted?.event_type || "note";
      setInput("");
      setCustomDate("");
      setIsReminderMode(false);
      setShowDatePicker(false);
      setShowAllArchive(false);
      setSynthesis(null);
      setSelectedLocation("");

      if (soundEnabled) {
        playArchiveSound(evType);
      }
      setActionWave({ id: Date.now(), type: evType });
      setTimeout(() => setActionWave(null), 950);

      setJustArchived(created);
      setTotalCount((c) => c + 1);
      if (created.remind_at) {
        setUpcomingCount((c) => c + 1);
      }
      const newLocs = [
        ...(created.extracted?.from_location ? [created.extracted.from_location] : []),
        ...(created.extracted?.to_locations ?? []),
      ].filter((l) => l && l.trim().length > 0);
      if (newLocs.length > 0) {
        setLocations((prev) => Array.from(new Set([...prev, ...newLocs])).sort());
      }

      setTimeout(() => {
        setJustArchived(null);
        setAvatarBounce(true);
        setTimeout(() => setAvatarBounce(false), 600);
      }, 2250);

      showToast("Salvato nella tua memoria");
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Errore salvataggio");
    } finally {
      setIsSaving(false);
    }
  };

  const handleAskAI = async () => {
    const q = input.trim();
    if (!q) return;
    await fetchMemories(q, selectedLocation, true);
  };

  const handleDelete = async (id: string) => {
    try {
      const res = await fetch(`/api/memories/${id}`, { method: "DELETE" });
      if (!res.ok) throw new Error("Eliminazione fallita");
      setMemories((prev) => prev.filter((m) => m.id !== id));
      setTotalCount((c) => Math.max(0, c - 1));
      showToast("Appunto eliminato");
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Errore eliminazione");
    }
  };

  const handleUpdate = async (id: string) => {
    const raw = editingText.trim();
    if (!raw || isUpdatingId) return;
    setIsUpdatingId(id);
    setErrorMsg(null);
    try {
      const res = await fetch(`/api/memories/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ raw_text: raw }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Aggiornamento fallito");
      const updated = data.memory as MemoryRecord;
      setMemories((prev) =>
        prev.map((m) => (m.id === id ? updated : m))
      );
      setEditingId(null);
      setJustUpdatedId(id);
      setTimeout(() => setJustUpdatedId(null), 2000);
      if (soundEnabled) {
        playArchiveSound(updated.extracted?.event_type || "note");
      }
      setAvatarBounce(true);
      setTimeout(() => setAvatarBounce(false), 600);
      showToast("Modifica salvata!");
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Errore aggiornamento");
    } finally {
      setIsUpdatingId(null);
    }
  };

  const toggleVoice = () => {
    if (isListening) {
      recognitionRef.current?.stop();
      setIsListening(false);
      return;
    }

    const w = window as unknown as {
      SpeechRecognition?: new () => SpeechRecognitionLike;
      webkitSpeechRecognition?: new () => SpeechRecognitionLike;
    };
    const SpeechRec = w.SpeechRecognition || w.webkitSpeechRecognition;
    if (!SpeechRec) {
      setErrorMsg("Dettatura vocale non supportata su questo browser.");
      return;
    }

    const rec = new SpeechRec();
    rec.lang = "it-IT";
    rec.interimResults = true;
    rec.continuous = false;
    voiceTranscriptRef.current = "";

    rec.onresult = (ev) => {
      let transcript = "";
      for (let i = 0; i < ev.results.length; i++) {
        transcript += ev.results[i][0]?.transcript ?? "";
      }
      voiceTranscriptRef.current = transcript;
      setInput(transcript);
    };
    rec.onerror = () => setIsListening(false);
    rec.onend = () => {
      setIsListening(false);
      const raw = voiceTranscriptRef.current.trim();
      if (!raw) return;
      setIsCleaningVoice(true);
      fetch("/api/voice/cleanup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: raw }),
      })
        .then((r) => (r.ok ? r.json() : null))
        .then((data: { text?: string } | null) => {
          if (data?.text) {
            setInput(data.text);
          }
        })
        .catch(() => {})
        .finally(() => setIsCleaningVoice(false));
    };

    recognitionRef.current = rec;
    setIsListening(true);
    rec.start();
  };

  const loadUpcomingReminders = useCallback(async () => {
    if (!dbConfigured) return;
    setIsLoadingUpcoming(true);
    try {
      const res = await fetch("/api/reminders", { cache: "no-store" });
      if (!res.ok) return;
      const data = (await res.json()) as { reminders?: MemoryRecord[] };
      const list = data.reminders ?? [];
      setUpcomingReminders(list);
      setUpcomingCount(list.length);
    } finally {
      setIsLoadingUpcoming(false);
    }
  }, [dbConfigured]);

  const handleReminderAction = async (
    id: string,
    action: "complete" | "snooze",
    minutes?: number
  ) => {
    try {
      const res = await fetch(`/api/reminders/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, minutes }),
      });
      if (!res.ok) throw new Error("Aggiornamento promemoria fallito");
      const data = (await res.json()) as { reminder: MemoryRecord };
      setMemories((prev) =>
        prev.map((m) => (m.id === id ? data.reminder : m))
      );
      if (action === "complete") {
        setUpcomingReminders((prev) => prev.filter((r) => r.id !== id));
        setUpcomingCount((c) => Math.max(0, c - 1));
        setJustUpdatedId(id);
        setTimeout(() => setJustUpdatedId(null), 2000);
        setAvatarBounce(true);
        setTimeout(() => setAvatarBounce(false), 600);
        if (soundEnabled) playArchiveSound("note");
        showToast("Promemoria completato!");
      } else {
        setUpcomingReminders((prev) =>
          prev.map((r) => (r.id === id ? data.reminder : r))
        );
        if (soundEnabled) playArchiveSound("reminder");
        showToast(minutes === 1440 ? "Rimandato a domani" : "Rimandato di 1 ora");
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Errore promemoria");
    }
  };

  const handlePhotoChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    setIsReadingPhoto(true);
    setErrorMsg(null);
    try {
      const base64 = await new Promise<string>((resolve, reject) => {
        const img = new Image();
        const url = URL.createObjectURL(file);
        img.onload = () => {
          const maxDim = 1280;
          let { width, height } = img;
          if (width > maxDim || height > maxDim) {
            if (width > height) {
              height = Math.round((height * maxDim) / width);
              width = maxDim;
            } else {
              width = Math.round((width * maxDim) / height);
              height = maxDim;
            }
          }
          const canvas = document.createElement("canvas");
          canvas.width = width;
          canvas.height = height;
          const ctx = canvas.getContext("2d");
          if (!ctx) {
            URL.revokeObjectURL(url);
            reject(new Error("Canvas non disponibile"));
            return;
          }
          ctx.drawImage(img, 0, 0, width, height);
          const dataUrl = canvas.toDataURL("image/jpeg", 0.82);
          URL.revokeObjectURL(url);
          resolve(dataUrl.split(",")[1] || "");
        };
        img.onerror = () => {
          URL.revokeObjectURL(url);
          reject(new Error("Impossibile leggere l'immagine"));
        };
        img.src = url;
      });

      const res = await fetch("/api/memories/ocr", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          imageBase64: base64,
          mimeType: "image/jpeg",
          note: input.trim() || undefined,
        }),
      });
      const data = (await res.json()) as { text?: string; error?: string };
      if (!res.ok || !data.text) {
        throw new Error(data.error || "Errore lettura foto");
      }
      setInput(data.text);
      if (soundEnabled) playArchiveSound("note");
      showToast("Testo estratto dalla foto!");
      inputRef.current?.focus();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Errore lettura foto");
    } finally {
      setIsReadingPhoto(false);
    }
  };

  const handleLogout = async () => {
    await fetch("/api/auth/logout", { method: "POST" });
    router.push("/login");
    router.refresh();
  };

  const isLight = theme === "light";
  const hasQuery = input.trim().length > 0;
  const isSearchMode = mode === "search";
  const isFiltering = (isSearchMode && hasQuery) || selectedLocation.length > 0;
  const showResults = isFiltering || showAllArchive;
  const faceState: TalkingFaceState = isListening
    ? "listening"
    : isSaving || isSearching || isSynthesizing || isCleaningVoice || isReadingPhoto
    ? "thinking"
    : justArchived || synthesis
    ? "speaking"
    : "idle";
  const initials = useMemo(() => {
    return (user.name || user.email)
      .split(" ")
      .map((s) => s[0])
      .join("")
      .slice(0, 2)
      .toUpperCase();
  }, [user]);

  return (
    <div
      onMouseMove={(e) => setSpotlight({ x: e.clientX, y: e.clientY })}
      className={`relative min-h-screen transition-colors duration-300 ${
        isLight
          ? "bg-[#F4F1EA] text-[#1F2421]"
          : "bg-[#14161B] text-[#F4F1EA]"
      }`}
    >
      {/* Subtle Warm Dot Grid */}
      <div
        className={`pointer-events-none fixed inset-0 bg-neural-grid ${
          isLight ? "opacity-55" : "opacity-35"
        }`}
      />
      {spotlight && !isLight && (
        <div
          className="pointer-events-none fixed inset-0 transition-opacity duration-300"
          style={{
            background: `radial-gradient(520px circle at ${spotlight.x}px ${spotlight.y}px, rgba(44, 165, 104, 0.08), transparent 65%)`,
          }}
        />
      )}

      {/* Toast Notification */}
      <AnimatePresence>
        {toastMsg && (
          <motion.div
            initial={{ opacity: 0, y: -16, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -12, scale: 0.96 }}
            className="fixed top-5 left-1/2 z-50 flex -translate-x-1/2 items-center gap-2 rounded-full border border-emerald-400/30 bg-slate-900/90 px-4 py-2 text-sm font-medium text-emerald-200 shadow-2xl backdrop-blur-xl"
          >
            <Check className="h-4 w-4 text-emerald-400" />
            {toastMsg}
          </motion.div>
        )}
      </AnimatePresence>

      {/* Motion Graphics Launch Splash */}
      <AnimatePresence>
        {isLaunching && (
          <motion.div
            key="launch-splash"
            initial={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.35, ease: "easeInOut" }}
            onClick={() => setIsLaunching(false)}
            className={`fixed inset-0 z-50 flex flex-col items-center justify-center ${
              isLight ? "bg-[#F4F1EA]" : "bg-[#14161B]"
            }`}
          >
            {/* Expanding ripple rings */}
            <motion.div
              initial={{ scale: 0.5, opacity: 0.7 }}
              animate={{ scale: 2.3, opacity: 0 }}
              transition={{ duration: 1.15, ease: "easeOut" }}
              className="pointer-events-none absolute h-32 w-32 rounded-[42px] border-2 border-[#2CA568]/50"
            />
            <motion.div
              initial={{ scale: 0.5, opacity: 0.5 }}
              animate={{ scale: 2.8, opacity: 0 }}
              transition={{ duration: 1.35, delay: 0.12, ease: "easeOut" }}
              className="pointer-events-none absolute h-32 w-32 rounded-[42px] border-2 border-[#E2AD44]/40"
            />

            {/* Elastic Pop-in Avatar with shared layoutId */}
            <motion.div
              layoutId="memo-hero-avatar"
              initial={{ scale: 0.35, rotate: -8 }}
              animate={{ scale: 1, rotate: 0 }}
              transition={{ type: "spring", stiffness: 320, damping: 18 }}
              className="relative shadow-[0_24px_60px_-15px_rgba(226,173,68,0.45)]"
            >
              <TalkingFaceIcon
                state="speaking"
                animateEntrance
                className="h-32 w-32 sm:h-36 sm:w-36"
              />
            </motion.div>

            {/* Mask-reveal Title */}
            <div className="mt-5 overflow-hidden text-center">
              <motion.div
                initial={{ y: 36, opacity: 0 }}
                animate={{ y: 0, opacity: 1 }}
                transition={{ duration: 0.45, delay: 0.32, ease: [0.22, 1, 0.36, 1] }}
              >
                <p
                  className={`text-2xl font-bold tracking-tight sm:text-3xl ${
                    isLight ? "text-[#1F2421]" : "text-[#F4F1EA]"
                  }`}
                >
                  MEMO<span className="text-[#2CA568]">·</span>MT
                </p>
                <p
                  className={`mt-1 text-xs font-medium tracking-[0.22em] uppercase ${
                    isLight ? "text-stone-500" : "text-stone-400"
                  }`}
                >
                  Archivio Personale
                </p>
              </motion.div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Top Navigation */}
      <header className="relative z-10 mx-auto flex max-w-4xl items-center justify-between px-4 pt-5 pb-2 sm:px-6">
        <div className="flex items-center gap-3">
          {!isLaunching ? (
            <motion.button
              type="button"
              layoutId="memo-hero-avatar"
              onClick={() => setIsLaunching(true)}
              title="Rivedi animazione"
              animate={
                avatarBounce
                  ? { scale: [1, 1.22, 0.92, 1.06, 1], rotate: [0, -5, 4, 0] }
                  : { scale: 1, rotate: 0 }
              }
              transition={
                avatarBounce
                  ? { duration: 0.52, ease: "easeOut" }
                  : { type: "spring", stiffness: 280, damping: 24 }
              }
              className="relative cursor-pointer"
            >
              <TalkingFaceIcon
                state={avatarBounce ? "speaking" : faceState}
                isLight={isLight}
                className="h-12 w-12"
              />
            </motion.button>
          ) : (
            <div className="h-12 w-12" />
          )}
          <div>
            <h1
              className={`text-lg font-bold tracking-tight sm:text-xl ${
                isLight ? "text-[#1F2421]" : "text-[#F4F1EA]"
              }`}
            >
              MEMO<span className="text-[#2CA568]">·</span>MT
            </h1>
            <p
              className={`text-xs font-medium tracking-wider uppercase ${
                isLight ? "text-stone-500" : "text-stone-400"
              }`}
            >
              Archivio Personale
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 sm:gap-2.5">
          <motion.div
            animate={avatarBounce ? { scale: [1, 1.12, 1] } : { scale: 1 }}
            transition={{ duration: 0.4 }}
            className={`hidden items-center gap-2 rounded-full border px-3 py-1.5 text-xs sm:flex ${
              isLight
                ? "border-[#E5DFD2] bg-white text-stone-600 shadow-sm"
                : "border-[#2C313A] bg-[#1E2128] text-stone-300"
            }`}
          >
            <span className="h-1.5 w-1.5 rounded-full bg-[#2CA568]" />
            <span>{totalCount} memorie</span>
            <span className="opacity-40">•</span>
            <span>{locations.length} luoghi</span>
          </motion.div>

          <button
            type="button"
            onClick={toggleSound}
            title={soundEnabled ? "Disattiva effetti sonori" : "Attiva effetti sonori"}
            className={`flex h-9 w-9 items-center justify-center rounded-full border transition ${
              isLight
                ? "border-[#E5DFD2] bg-white text-stone-600 hover:bg-stone-50 shadow-sm"
                : "border-[#2C313A] bg-[#1E2128] text-stone-300 hover:bg-[#262A33]"
            }`}
          >
            {soundEnabled ? (
              <Volume2 className="h-4 w-4 text-[#2CA568]" />
            ) : (
              <VolumeX className="h-4 w-4 opacity-50" />
            )}
          </button>

          <button
            type="button"
            onClick={toggleTheme}
            title={isLight ? "Passa a tema scuro" : "Passa a tema chiaro"}
            className={`flex h-9 w-9 items-center justify-center rounded-full border transition ${
              isLight
                ? "border-slate-200 bg-white/80 text-slate-700 hover:bg-white shadow-sm"
                : "border-white/10 bg-white/[0.04] text-slate-300 hover:bg-white/10"
            }`}
          >
            {isLight ? <Moon className="h-4 w-4" /> : <Sun className="h-4 w-4 text-amber-300" />}
          </button>

          {pushStatus !== "unsupported" && (
            <button
              type="button"
              onClick={() => void handleTogglePush()}
              disabled={pushStatus === "loading"}
              title={
                pushStatus === "subscribed"
                  ? "Notifiche attive (clicca per inviare un test)"
                  : pushStatus === "denied"
                  ? "Notifiche bloccate dal browser"
                  : "Attiva notifiche Push"
              }
              className={`flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium transition ${
                pushStatus === "subscribed"
                  ? isLight
                    ? "border-emerald-300 bg-emerald-50 text-emerald-700 hover:bg-emerald-100"
                    : "border-emerald-400/40 bg-emerald-500/15 text-emerald-200 hover:bg-emerald-500/25"
                  : pushStatus === "denied"
                  ? "border-rose-500/30 bg-rose-500/10 text-rose-400"
                  : isLight
                  ? "border-slate-200 bg-white/80 text-slate-700 hover:bg-white shadow-sm"
                  : "border-white/10 bg-white/[0.04] text-slate-300 hover:bg-white/10"
              }`}
            >
              {pushStatus === "loading" ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : pushStatus === "subscribed" ? (
                <BellRing className={`h-4 w-4 ${isLight ? "text-emerald-600" : "text-emerald-300"}`} />
              ) : pushStatus === "denied" ? (
                <BellOff className="h-4 w-4 text-rose-400" />
              ) : (
                <Bell className={`h-4 w-4 ${isLight ? "text-sky-600" : "text-cyan-300"}`} />
              )}
              <span className="hidden md:inline">
                {pushStatus === "subscribed"
                  ? "Notifiche ON"
                  : pushStatus === "denied"
                  ? "Bloccate"
                  : "Attiva notifiche"}
              </span>
            </button>
          )}

          <div
            className={`flex items-center gap-2 rounded-full border py-1 pr-2 pl-1.5 backdrop-blur-md ${
              isLight
                ? "border-slate-200 bg-white/80 shadow-sm"
                : "border-white/10 bg-white/[0.04]"
            }`}
          >
            {user.picture ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={user.picture}
                alt={user.name}
                className="h-7 w-7 rounded-full object-cover"
              />
            ) : (
              <div className="flex h-7 w-7 items-center justify-center rounded-full bg-indigo-500/30 text-xs font-bold text-indigo-200">
                {initials}
              </div>
            )}
            <span
              className={`hidden max-w-[120px] truncate text-xs font-medium sm:inline ${
                isLight ? "text-slate-700" : "text-slate-200"
              }`}
            >
              {user.name}
            </span>
            <button
              onClick={handleLogout}
              title="Esci"
              className={`rounded-full p-1 transition ${
                isLight
                  ? "text-slate-500 hover:bg-slate-100 hover:text-slate-900"
                  : "text-slate-400 hover:bg-white/10 hover:text-white"
              }`}
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </div>
      </header>

      {/* Main Container */}
      <main className="relative z-10 mx-auto max-w-4xl px-4 pt-6 pb-24 sm:px-6 sm:pt-10">
        {!dbConfigured && (
          <div className="mb-6 rounded-2xl border border-amber-500/30 bg-amber-500/10 p-4 text-sm text-amber-200 backdrop-blur-md">
            <strong className="font-semibold">Database non ancora collegato:</strong>{" "}
            imposta <code className="rounded bg-black/40 px-1.5 py-0.5">DATABASE_URL</code> nelle
            variabili d&apos;ambiente per attivare il salvataggio e la ricerca.
          </div>
        )}

        {/* Hero Omni-Bar */}
        <section className="mb-6">
          <div
            className={`group relative overflow-hidden rounded-[28px] border p-2.5 transition-all sm:p-3 ${
              isLight
                ? "border-[#E5DFD2] bg-white shadow-[0_14px_38px_-18px_rgba(31,36,33,0.12)] focus-within:border-[#2CA568]/60"
                : "border-[#2C313A] bg-[#1E2128] shadow-[0_14px_38px_-18px_rgba(0,0,0,0.5)] focus-within:border-[#2CA568]/60"
            }`}
          >
            {/* Action Wave Effect on Archive */}
            <AnimatePresence>
              {actionWave && (
                <motion.div
                  key={actionWave.id}
                  initial={{ scale: 0.15, opacity: 0.55 }}
                  animate={{ scale: 3.4, opacity: 0 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.85, ease: [0.16, 1, 0.3, 1] }}
                  className="pointer-events-none absolute -right-6 -bottom-6 h-44 w-44 rounded-full"
                  style={{
                    background:
                      actionWave.type === "move"
                        ? "radial-gradient(circle, rgba(70,108,227,0.45) 0%, rgba(70,108,227,0) 70%)"
                        : actionWave.type === "reminder"
                        ? "radial-gradient(circle, rgba(226,173,68,0.5) 0%, rgba(226,173,68,0) 70%)"
                        : "radial-gradient(circle, rgba(44,165,104,0.45) 0%, rgba(44,165,104,0) 70%)",
                  }}
                />
              )}
            </AnimatePresence>
            {/* Mode Switcher: Scrivi vs Cerca */}
            <div className="mb-1 flex items-center justify-between px-2.5 pt-1 sm:px-3">
              <div
                className={`inline-flex rounded-full p-1 ${
                  isLight ? "bg-[#F4F1EA]" : "bg-[#14161B]"
                }`}
              >
                <button
                  type="button"
                  onClick={() => {
                    setMode("write");
                    setSynthesis(null);
                    setSelectedLocation("");
                    setShowAllArchive(false);
                    inputRef.current?.focus();
                  }}
                  className={`flex items-center gap-1.5 rounded-full px-3.5 py-1 text-xs font-semibold transition sm:text-sm ${
                    !isSearchMode
                      ? "bg-[#2CA568] text-white shadow-sm"
                      : isLight
                      ? "text-stone-600 hover:text-stone-900"
                      : "text-stone-400 hover:text-stone-200"
                  }`}
                >
                  <Edit3 className="h-3.5 w-3.5" />
                  <span>Scrivi</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMode("search");
                    setTimeout(() => inputRef.current?.focus(), 0);
                  }}
                  className={`flex items-center gap-1.5 rounded-full px-3.5 py-1 text-xs font-semibold transition sm:text-sm ${
                    isSearchMode
                      ? "bg-[#466CE3] text-white shadow-sm"
                      : isLight
                      ? "text-stone-600 hover:text-stone-900"
                      : "text-stone-400 hover:text-stone-200"
                  }`}
                >
                  <Search className="h-3.5 w-3.5" />
                  <span>Cerca</span>
                </button>
              </div>
              <span
                className={`hidden text-[11px] sm:inline ${
                  isLight ? "text-stone-400" : "text-stone-500"
                }`}
              >
                {isSearchMode ? "Ricerca istantanea attiva" : "Modalità inserimento rapido"}
              </span>
            </div>

            <div className="flex items-start gap-3 px-2.5 pt-2 pb-1 sm:px-3">
              <div
                className={`mt-1 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${
                  isSearchMode
                    ? isLight
                      ? "bg-[#EEF2FF] text-[#3557C7]"
                      : "bg-[#466CE3]/20 text-[#93B4FF]"
                    : isLight
                    ? "bg-[#ECFDF5] text-[#2CA568]"
                    : "bg-[#2CA568]/15 text-[#6EE7B7]"
                }`}
              >
                {isSearching ? (
                  <Loader2 className="h-5 w-5 animate-spin" />
                ) : isSearchMode ? (
                  <Search className="h-5 w-5" />
                ) : (
                  <Plus className="h-5 w-5" />
                )}
              </div>

              <textarea
                ref={inputRef}
                rows={isSearchMode || showResults || editingId ? 1 : 4}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault();
                    if (isSearchMode) {
                      void handleAskAI();
                    } else {
                      void handleSave();
                    }
                  } else if (e.key === "Escape" && hasQuery) {
                    e.preventDefault();
                    setInput("");
                    setSynthesis(null);
                  }
                }}
                placeholder={
                  isSearchMode
                    ? "Scrivi una parola per cercare nell'archivio…"
                    : "Scrivi o detta un appunto, uno spostamento o un promemoria…"
                }
                className={`w-full resize-none bg-transparent text-[17px] leading-relaxed transition-all focus:outline-none sm:text-lg ${
                  isSearchMode || showResults || editingId
                    ? "min-h-[38px]"
                    : "min-h-[112px] sm:min-h-[120px]"
                } ${
                  isLight
                    ? "text-slate-900 placeholder-slate-400"
                    : "text-white placeholder-slate-500"
                }`}
              />

              {hasQuery && (
                <button
                  type="button"
                  onClick={() => {
                    setInput("");
                    setSynthesis(null);
                    inputRef.current?.focus();
                  }}
                  title="Cancella testo (Esc)"
                  aria-label="Cancella testo"
                  className={`mt-1 flex h-8 w-8 shrink-0 items-center justify-center rounded-full transition ${
                    isLight
                      ? "bg-slate-100 text-slate-600 hover:bg-slate-200 hover:text-slate-900"
                      : "bg-white/10 text-slate-300 hover:bg-white/20 hover:text-white"
                  }`}
                >
                  <X className="h-4 w-4" />
                </button>
              )}
            </div>

            <div
              className={`flex flex-wrap items-center justify-between gap-2.5 border-t px-2.5 pt-3 pb-1 sm:px-3 ${
                isLight ? "border-slate-200/80" : "border-white/[0.07]"
              }`}
            >
              <div className="flex flex-wrap items-center gap-2 text-sm">
                <button
                  type="button"
                  onClick={toggleVoice}
                  className={`flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium transition sm:text-sm ${
                    isListening
                      ? "animate-pulse border-rose-500/50 bg-rose-500/20 text-rose-500"
                      : isLight
                      ? "border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100"
                      : "border-white/10 bg-white/[0.04] text-slate-300 hover:bg-white/10"
                  }`}
                >
                  {isListening ? (
                    <>
                      <MicOff className="h-4 w-4" />
                      <span>Stop</span>
                    </>
                  ) : isCleaningVoice ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin text-cyan-400" />
                      <span>Correggo…</span>
                    </>
                  ) : (
                    <>
                      <Mic className={`h-4 w-4 ${isLight ? "text-sky-600" : "text-cyan-300"}`} />
                      <span>Detta</span>
                    </>
                  )}
                </button>

                {!isSearchMode && (
                  <>
                    <input
                      ref={photoInputRef}
                      type="file"
                      accept="image/*"
                      capture="environment"
                      onChange={(e) => void handlePhotoChange(e)}
                      className="hidden"
                    />
                    <button
                      type="button"
                      onClick={() => photoInputRef.current?.click()}
                      disabled={isReadingPhoto}
                      title="Scatta o carica una foto (legge il testo in automatico)"
                      className={`flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium transition disabled:opacity-50 sm:text-sm ${
                        isLight
                          ? "border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100"
                          : "border-white/10 bg-white/[0.04] text-slate-300 hover:bg-white/10"
                      }`}
                    >
                      {isReadingPhoto ? (
                        <>
                          <Loader2 className="h-4 w-4 animate-spin text-[#E2AD44]" />
                          <span>Leggo foto…</span>
                        </>
                      ) : (
                        <>
                          <Camera className="h-4 w-4 text-[#E2AD44]" />
                          <span>Foto</span>
                        </>
                      )}
                    </button>
                  </>
                )}

                <button
                  type="button"
                  onClick={() => setShowDatePicker((v) => !v)}
                  className={`flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium transition sm:text-sm ${
                    customDate
                      ? isLight
                        ? "border-sky-400 bg-sky-50 text-sky-700"
                        : "border-cyan-400/50 bg-cyan-500/15 text-cyan-200"
                      : isLight
                      ? "border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100"
                      : "border-white/10 bg-white/[0.04] text-slate-300 hover:bg-white/10"
                  }`}
                  title="Imposta data/ora evento"
                >
                  <CalendarClock className={`h-4 w-4 ${isLight ? "text-indigo-600" : "text-indigo-300"}`} />
                  <span>{customDate ? "Data scelta" : "Adesso"}</span>
                </button>

                {showDatePicker && (
                  <div
                    className={`flex flex-wrap items-center gap-1.5 rounded-full border px-3 py-1 ${
                      isLight
                        ? "border-slate-300 bg-slate-100"
                        : "border-white/15 bg-black/50"
                    }`}
                  >
                    <input
                      type="datetime-local"
                      value={customDate}
                      onChange={(e) => setCustomDate(e.target.value)}
                      className={`bg-transparent text-xs focus:outline-none ${
                        isLight
                          ? "text-slate-800 [color-scheme:light]"
                          : "text-slate-200 [color-scheme:dark]"
                      }`}
                    />
                    {customDate && (
                      <>
                        <button
                          type="button"
                          onClick={() => setIsReminderMode((v) => !v)}
                          className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-medium transition ${
                            isReminderMode
                              ? "bg-amber-500/25 text-amber-600 ring-1 ring-amber-400/50"
                              : isLight
                              ? "bg-white text-slate-700 hover:bg-slate-200"
                              : "bg-white/10 text-slate-300 hover:bg-white/15"
                          }`}
                          title="Invia una notifica Push a quest'ora"
                        >
                          <Bell className="h-3 w-3" />
                          {isReminderMode ? "Notifica ON" : "Notificami"}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setCustomDate("");
                            setIsReminderMode(false);
                          }}
                          title="Ripristina adesso"
                          className={isLight ? "text-slate-500 hover:text-slate-900" : "text-slate-400 hover:text-white"}
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      </>
                    )}
                  </div>
                )}

                <span
                  className={`hidden items-center gap-1 rounded-md border px-2 py-0.5 font-mono text-[11px] sm:inline-flex ${
                    isLight
                      ? "border-slate-200 bg-slate-100 text-slate-500"
                      : "border-white/10 bg-white/[0.03] text-slate-400"
                  }`}
                >
                  Ctrl+K
                </span>

                {hasQuery && (
                  <button
                    type="button"
                    onClick={() => {
                      setInput("");
                      setSynthesis(null);
                    }}
                    className={`flex items-center gap-1 rounded-full px-2.5 py-1 text-xs ${
                      isLight
                        ? "text-slate-500 hover:bg-slate-100 hover:text-slate-900"
                        : "text-slate-400 hover:bg-white/10 hover:text-white"
                    }`}
                  >
                    <X className="h-3.5 w-3.5" />
                    Pulisci
                  </button>
                )}
              </div>

              <div className="flex items-center gap-2">
                {isSearchMode && hasQuery && memories.length > 0 && (
                  <button
                    type="button"
                    onClick={() => void handleAskAI()}
                    disabled={isSynthesizing}
                    className={`flex items-center gap-1.5 rounded-full border px-4 py-2 text-xs font-medium transition disabled:opacity-50 sm:text-sm ${
                      isLight
                        ? "border-indigo-300 bg-indigo-50 text-indigo-700 hover:bg-indigo-100"
                        : "border-indigo-400/30 bg-indigo-500/15 text-indigo-200 hover:bg-indigo-500/25"
                    }`}
                  >
                    {isSynthesizing ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Sparkles className={`h-4 w-4 ${isLight ? "text-indigo-600" : "text-indigo-300"}`} />
                    )}
                    <span>Dove &amp; Quando?</span>
                  </button>
                )}

                {!isSearchMode && (
                  <button
                    type="button"
                    onClick={() => void handleSave()}
                    disabled={!hasQuery || isSaving || !dbConfigured}
                    className="flex items-center gap-1.5 rounded-full bg-[#2CA568] px-5 py-2 text-xs font-semibold text-white shadow-sm transition hover:bg-[#25905A] disabled:cursor-not-allowed disabled:opacity-40 sm:text-sm"
                  >
                    {isSaving ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Plus className="h-4 w-4" />
                    )}
                    <span>Archivia</span>
                  </button>
                )}
              </div>
            </div>
          </div>

          {errorMsg && (
            <p className="mt-2 px-2 text-xs text-rose-400">{errorMsg}</p>
          )}
        </section>

        {/* Action-Themed Confirmation Card (glides up to avatar on exit) */}
        <AnimatePresence>
          {justArchived && (() => {
            const evType = justArchived.extracted?.event_type || "note";
            const isMove = evType === "move";
            const isRem = evType === "reminder";
            const cardColors = isMove
              ? isLight
                ? "border-[#C7D2FE] bg-[#EEF2FF]/90 text-[#1F2421]"
                : "border-[#466CE3]/40 bg-[#466CE3]/15 text-[#F4F1EA]"
              : isRem
              ? isLight
                ? "border-[#FDE68A] bg-[#FEF7E6]/95 text-[#1F2421]"
                : "border-[#E2AD44]/40 bg-[#E2AD44]/15 text-[#F4F1EA]"
              : isLight
              ? "border-[#A7F3D0] bg-[#ECFDF5]/95 text-[#1F2421]"
              : "border-[#2CA568]/40 bg-[#2CA568]/15 text-[#F4F1EA]";
            const accentText = isMove
              ? isLight ? "text-[#3557C7]" : "text-[#93B4FF]"
              : isRem
              ? isLight ? "text-[#9A6B13]" : "text-[#FCD34D]"
              : isLight ? "text-[#1E7A4D]" : "text-[#6EE7B7]";

            return (
              <motion.section
                initial={{ opacity: 0, y: 14, scale: 0.96 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: -38, scale: 0.84 }}
                transition={{ type: "spring", stiffness: 320, damping: 24 }}
                className={`mb-6 overflow-hidden rounded-[24px] border p-4 shadow-md sm:p-5 ${cardColors}`}
              >
                <div className="mb-2 flex items-center justify-between text-xs">
                  <span className={`inline-flex items-center gap-1.5 font-semibold tracking-wider uppercase ${accentText}`}>
                    {isRem ? (
                      <motion.span
                        animate={{ rotate: [0, -18, 18, -12, 12, 0] }}
                        transition={{ duration: 0.65, delay: 0.1 }}
                        className="inline-flex"
                      >
                        <BellRing className="h-4 w-4" />
                      </motion.span>
                    ) : isMove ? (
                      <motion.span
                        animate={{ x: [0, 5, 0] }}
                        transition={{ duration: 0.6, delay: 0.1 }}
                        className="inline-flex"
                      >
                        <ArrowRight className="h-4 w-4" />
                      </motion.span>
                    ) : (
                      <Check className="h-4 w-4" />
                    )}
                    {isRem
                      ? "Promemoria programmato"
                      : isMove
                      ? "Spostamento memorizzato"
                      : "Memorizzato in archivio"}
                  </span>
                  <span className={isLight ? "text-stone-500" : "text-stone-400"}>
                    {formatDateTime(justArchived.occurred_at).full}
                  </span>
                </div>
                <p className="text-base font-medium leading-relaxed">{justArchived.raw_text}</p>
                <div className="mt-3 flex flex-wrap gap-1.5">
                  {justArchived.remind_at && (
                    <span
                      className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-0.5 text-xs font-medium ${
                        isLight
                          ? "border-amber-300 bg-amber-50 text-amber-800"
                          : "border-amber-400/35 bg-amber-500/15 text-amber-200"
                      }`}
                    >
                      <BellRing className="h-3.5 w-3.5" />
                      Promemoria: {formatDateTime(justArchived.remind_at).full}
                    </span>
                  )}
                  {justArchived.extracted?.items?.map((item, i) => (
                    <span
                      key={i}
                      className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-0.5 text-xs font-medium ${
                        isLight
                          ? "border-indigo-300 bg-white/80 text-indigo-800"
                          : "border-indigo-400/30 bg-indigo-500/15 text-indigo-200"
                      }`}
                    >
                      <Package className="h-3.5 w-3.5" />
                      {item.qty ? `${item.qty}× ` : ""}
                      {item.name}
                    </span>
                  ))}
                  {(justArchived.extracted?.from_location ||
                    justArchived.extracted?.to_locations?.length > 0) && (
                    <span
                      className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-0.5 text-xs font-medium ${
                        isLight
                          ? "border-sky-300 bg-white/80 text-sky-800"
                          : "border-cyan-400/30 bg-cyan-500/15 text-cyan-200"
                      }`}
                    >
                      <MapPin className="h-3.5 w-3.5" />
                      {justArchived.extracted.from_location && `Da: ${justArchived.extracted.from_location}`}
                      {justArchived.extracted.from_location &&
                        justArchived.extracted.to_locations?.length > 0 &&
                        " → "}
                      {justArchived.extracted.to_locations?.length > 0 &&
                        `A: ${justArchived.extracted.to_locations.join(", ")}`}
                    </span>
                  )}
                </div>
              </motion.section>
            );
          })()}
        </AnimatePresence>

        {/* AI Synthesis Card ("Dove & Quando") */}
        <AnimatePresence>
          {synthesis && (
            <motion.section
              initial={{ opacity: 0, y: -10, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -8, scale: 0.98 }}
              className={`mb-6 overflow-hidden rounded-2xl border p-4 shadow-xl backdrop-blur-xl sm:p-5 ${
                isLight
                  ? "border-emerald-300 bg-emerald-50/90"
                  : "border-emerald-400/30 bg-gradient-to-br from-emerald-500/10 via-cyan-500/5 to-indigo-500/10"
              }`}
            >
              <div className="mb-2 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Sparkles className={`h-4 w-4 ${isLight ? "text-emerald-600" : "text-emerald-300"}`} />
                  <span
                    className={`text-xs font-semibold tracking-wider uppercase sm:text-sm ${
                      isLight ? "text-emerald-700" : "text-emerald-300"
                    }`}
                  >
                    {synthesis.source === "ai"
                      ? "Sintesi AI · Stato attuale"
                      : "Ultimo movimento registrato"}
                  </span>
                </div>
                {synthesis.last_event_date && (
                  <span className={`text-xs sm:text-sm ${isLight ? "text-slate-500" : "text-slate-400"}`}>
                    {formatDateTime(synthesis.last_event_date).full}
                  </span>
                )}
              </div>
              <p className={`text-base leading-relaxed sm:text-[17px] ${isLight ? "text-slate-800" : "text-slate-100"}`}>
                {synthesis.current_status}
              </p>
              {synthesis.locations.length > 0 && (
                <div className="mt-3 flex flex-wrap gap-1.5">
                  {synthesis.locations.map((loc) => (
                    <button
                      key={loc}
                      type="button"
                      onClick={() =>
                        setSelectedLocation((prev) => (prev === loc ? "" : loc))
                      }
                      className="inline-flex items-center gap-1 rounded-full border border-emerald-400/30 bg-emerald-500/10 px-2.5 py-0.5 text-xs text-emerald-200 transition hover:bg-emerald-500/20"
                    >
                      <MapPin className="h-3 w-3" />
                      {loc}
                    </button>
                  ))}
                </div>
              )}
            </motion.section>
          )}
        </AnimatePresence>

        {/* Location Filter Pills (discreet) */}
        {(locations.length > 0 || totalCount > 0) && (
          <section className="mb-5 flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                if (selectedLocation) {
                  setSelectedLocation("");
                } else {
                  setShowAllArchive((v) => !v);
                }
              }}
              className={`shrink-0 rounded-full px-2.5 py-1 text-[11px] font-medium transition sm:text-xs ${
                showAllArchive && !selectedLocation
                  ? isLight
                    ? "bg-slate-200/80 text-slate-800"
                    : "bg-white/10 text-slate-200"
                  : isLight
                  ? "text-slate-500 hover:bg-slate-200/60 hover:text-slate-800"
                  : "text-slate-500 hover:bg-white/[0.06] hover:text-slate-300"
              }`}
            >
              {selectedLocation
                ? "Mostra tutti"
                : showAllArchive
                ? `Nascondi archivio (${totalCount})`
                : `Sfoglia archivio (${totalCount})`}
            </button>

            {locations.length > 0 && !showResults && (
              <button
                type="button"
                onClick={() => setShowLocations((v) => !v)}
                className={`shrink-0 rounded-full px-2.5 py-1 text-[11px] font-medium transition sm:text-xs ${
                  showLocations
                    ? isLight
                      ? "bg-slate-200/80 text-slate-800"
                      : "bg-white/10 text-slate-200"
                    : isLight
                    ? "text-slate-500 hover:bg-slate-200/60 hover:text-slate-800"
                    : "text-slate-500 hover:bg-white/[0.06] hover:text-slate-300"
                }`}
              >
                {showLocations ? "Nascondi luoghi" : `Luoghi (${locations.length})`}
              </button>
            )}

            {upcomingCount > 0 && (
              <button
                type="button"
                onClick={() => {
                  const next = !showUpcoming;
                  setShowUpcoming(next);
                  if (next) void loadUpcomingReminders();
                }}
                className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-medium transition sm:text-xs ${
                  showUpcoming
                    ? isLight
                      ? "bg-[#FEF7E6] text-[#9A6B13] ring-1 ring-[#E2AD44]/40"
                      : "bg-[#E2AD44]/20 text-[#FCD34D] ring-1 ring-[#E2AD44]/40"
                    : isLight
                    ? "text-[#9A6B13] hover:bg-[#FEF7E6]"
                    : "text-[#FCD34D]/80 hover:bg-[#E2AD44]/15"
                }`}
              >
                <Clock className="h-3 w-3" />
                {showUpcoming ? "Chiudi scadenze" : `In scadenza (${upcomingCount})`}
              </button>
            )}

            {(showResults || showLocations) &&
              locations.map((loc) => (
                <button
                  key={loc}
                  type="button"
                  onClick={() =>
                    setSelectedLocation((prev) => (prev === loc ? "" : loc))
                  }
                  className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-medium transition sm:text-xs ${
                    selectedLocation === loc
                      ? isLight
                        ? "bg-sky-100 text-sky-800"
                        : "bg-cyan-500/20 text-cyan-200"
                      : isLight
                      ? "bg-slate-200/50 text-slate-600 hover:bg-slate-200/90 hover:text-slate-900"
                      : "bg-white/[0.04] text-slate-400 hover:bg-white/[0.09] hover:text-slate-200"
                  }`}
                >
                  <MapPin className="h-2.5 w-2.5 opacity-60" />
                  {loc}
                </button>
              ))}
          </section>
        )}

        {/* Upcoming Reminders Panel */}
        <AnimatePresence>
          {showUpcoming && (
            <motion.section
              initial={{ opacity: 0, y: -8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              className={`mb-6 rounded-[24px] border p-4 sm:p-5 ${
                isLight
                  ? "border-[#FDE68A] bg-[#FEF7E6]/80"
                  : "border-[#E2AD44]/30 bg-[#E2AD44]/10"
              }`}
            >
              <div className="mb-3 flex items-center justify-between">
                <span
                  className={`inline-flex items-center gap-1.5 text-xs font-semibold tracking-wider uppercase sm:text-sm ${
                    isLight ? "text-[#9A6B13]" : "text-[#FCD34D]"
                  }`}
                >
                  <BellRing className="h-4 w-4" />
                  Promemoria in scadenza
                </span>
                {isLoadingUpcoming && <Loader2 className="h-4 w-4 animate-spin opacity-60" />}
              </div>

              {upcomingReminders.length === 0 && !isLoadingUpcoming ? (
                <p className={`text-sm ${isLight ? "text-stone-600" : "text-stone-300"}`}>
                  Nessun promemoria attivo al momento.
                </p>
              ) : (
                <div className="space-y-2.5">
                  {upcomingReminders.map((rem) => (
                    <div
                      key={rem.id}
                      className={`flex flex-col justify-between gap-2.5 rounded-2xl border p-3.5 sm:flex-row sm:items-center ${
                        isLight
                          ? "border-[#E5DFD2] bg-white"
                          : "border-[#2C313A] bg-[#1E2128]"
                      }`}
                    >
                      <div className="min-w-0 flex-1">
                        <p className={`text-sm font-medium sm:text-base ${isLight ? "text-[#1F2421]" : "text-[#F4F1EA]"}`}>
                          {rem.raw_text}
                        </p>
                        {rem.remind_at && (
                          <p className={`mt-1 inline-flex items-center gap-1 text-xs ${isLight ? "text-[#9A6B13]" : "text-[#FCD34D]"}`}>
                            <Clock className="h-3 w-3" />
                            {formatDateTime(rem.remind_at).full}
                          </p>
                        )}
                      </div>
                      <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => void handleReminderAction(rem.id, "complete")}
                          className="inline-flex items-center gap-1 rounded-full bg-[#2CA568] px-3 py-1 text-xs font-semibold text-white transition hover:bg-[#25905A]"
                        >
                          <Check className="h-3.5 w-3.5" />
                          Fatto
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleReminderAction(rem.id, "snooze", 60)}
                          className={`rounded-full border px-2.5 py-1 text-xs font-medium transition ${
                            isLight
                              ? "border-stone-200 bg-stone-50 text-stone-700 hover:bg-stone-100"
                              : "border-stone-700 bg-stone-800 text-stone-200 hover:bg-stone-700"
                          }`}
                        >
                          +1 ora
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleReminderAction(rem.id, "snooze", 1440)}
                          className={`rounded-full border px-2.5 py-1 text-xs font-medium transition ${
                            isLight
                              ? "border-stone-200 bg-stone-50 text-stone-700 hover:bg-stone-100"
                              : "border-stone-700 bg-stone-800 text-stone-200 hover:bg-stone-700"
                          }`}
                        >
                          Domani
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </motion.section>
          )}
        </AnimatePresence>

        {/* Timeline of Memories */}
        <section className="relative">
          {!showResults ? (
            <div
              className={`rounded-[28px] border px-6 py-10 text-center ${
                isLight
                  ? "border-[#E5DFD2] bg-white/80"
                  : "border-[#2C313A] bg-[#1E2128]/70"
              }`}
            >
              <div
                className={`mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl ${
                  isLight
                    ? "bg-[#2CA568]/10 text-[#2CA568]"
                    : "bg-[#2CA568]/15 text-[#6EE7B7]"
                }`}
              >
                <Search className="h-5 w-5" />
              </div>
              <h2
                className={`text-base font-semibold sm:text-lg ${
                  isLight ? "text-[#1F2421]" : "text-[#F4F1EA]"
                }`}
              >
                Archivio protetto in standby
              </h2>
              <p
                className={`mx-auto mt-2 max-w-md text-sm leading-relaxed sm:text-base ${
                  isLight ? "text-stone-500" : "text-stone-400"
                }`}
              >
                Le note archiviate restano nascoste finché non cerchi una parola o selezioni un luogo.
                Scrivi nella barra qui sopra per salvare o interrogare la memoria.
              </p>
            </div>
          ) : memories.length === 0 ? (
            <div className="rounded-3xl border border-dashed border-white/15 bg-white/[0.02] p-8 text-center backdrop-blur-md">
              <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-indigo-500/15 text-indigo-300">
                <Sparkles className="h-6 w-6" />
              </div>
              <h2 className="text-base font-semibold text-white">
                {hasQuery
                  ? "Nessuna memoria trovata per questa ricerca"
                  : "La tua memoria personale è pronta"}
              </h2>
              <p className="mx-auto mt-1 max-w-md text-sm text-slate-400">
                {hasQuery
                  ? "Premi Invio o clicca su Archivia per salvare questo testo come nuovo appunto."
                  : "Scrivi qualsiasi frase, nota o promemoria nella barra qui sopra."}
              </p>
            </div>
          ) : (
            <div className="relative space-y-4 pl-5 sm:pl-7">
              {/* Vertical Timeline Rail */}
              <div className="absolute top-3 bottom-3 left-1.5 w-px bg-gradient-to-b from-[#2CA568]/60 via-[#E2AD44]/40 to-transparent sm:left-2.5" />

              <AnimatePresence initial={false}>
                {memories.map((memory) => {
                  const dt = formatDateTime(memory.occurred_at);
                  const badge =
                    EVENT_LABELS[memory.extracted?.event_type || "note"] ??
                    EVENT_LABELS.note;
                  const isEditing = editingId === memory.id;
                  const isJustUpdated = justUpdatedId === memory.id;
                  const isUpdating = isUpdatingId === memory.id;

                  return (
                    <motion.article
                      key={memory.id}
                      layout
                      initial={{ opacity: 0, y: 12 }}
                      animate={{
                        opacity: 1,
                        y: 0,
                        scale: isJustUpdated ? [1, 1.015, 1] : 1,
                      }}
                      exit={{ opacity: 0, scale: 0.96 }}
                      transition={{ duration: 0.25 }}
                      className={`group relative rounded-[24px] border p-4 transition sm:p-5 ${
                        isJustUpdated
                          ? isLight
                            ? "border-[#2CA568] bg-[#ECFDF5]/60 shadow-[0_12px_30px_-10px_rgba(44,165,104,0.35)]"
                            : "border-[#2CA568] bg-[#2CA568]/15 shadow-[0_12px_30px_-10px_rgba(44,165,104,0.35)]"
                          : isLight
                          ? "border-[#E5DFD2] bg-white shadow-[0_8px_24px_-14px_rgba(31,36,33,0.1)] hover:border-[#D4CCBC]"
                          : "border-[#2C313A] bg-[#1E2128] shadow-lg hover:border-[#3A404B]"
                      }`}
                    >
                      {/* Timeline Node */}
                      <span
                        className={`absolute top-6 -left-[19px] h-2.5 w-2.5 rounded-full border-2 bg-[#2CA568] sm:-left-[23px] ${
                          isLight ? "border-[#F4F1EA]" : "border-[#14161B]"
                        }`}
                      />

                      {/* Card Header */}
                      <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <span
                            className={`rounded-full border px-2.5 py-0.5 text-xs font-semibold ${
                              isLight ? badge.lightColor : badge.darkColor
                            }`}
                          >
                            {badge.label}
                          </span>
                          <span className={`inline-flex items-center gap-1 text-xs sm:text-sm ${isLight ? "text-slate-500" : "text-slate-400"}`}>
                            <CalendarClock className="h-3.5 w-3.5 opacity-70" />
                            <span className={isLight ? "text-slate-700" : "text-slate-300"}>{dt.full}</span>
                            <span className="opacity-40">·</span>
                            <span>{dt.relative}</span>
                          </span>
                          <AnimatePresence>
                            {isJustUpdated && (
                              <motion.span
                                initial={{ opacity: 0, scale: 0.85 }}
                                animate={{ opacity: 1, scale: 1 }}
                                exit={{ opacity: 0, scale: 0.85 }}
                                className="inline-flex items-center gap-1 rounded-full bg-[#2CA568] px-2.5 py-0.5 text-xs font-semibold text-white"
                              >
                                <Check className="h-3 w-3" />
                                Salvato
                              </motion.span>
                            )}
                          </AnimatePresence>
                        </div>

                        <div className="flex items-center gap-1 opacity-100 transition sm:opacity-0 sm:group-hover:opacity-100">
                          <button
                            type="button"
                            onClick={() => {
                              setEditingId(memory.id);
                              setEditingText(memory.raw_text);
                            }}
                            title="Modifica"
                            className="rounded-lg p-1.5 text-slate-400 hover:bg-white/10 hover:text-white"
                          >
                            <Edit3 className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleDelete(memory.id)}
                            title="Elimina"
                            className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-500/15 hover:text-rose-300"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>

                      {/* Raw Text or Edit Box */}
                      {isEditing ? (
                        <div className="space-y-3">
                          <textarea
                            rows={5}
                            value={editingText}
                            onChange={(e) => setEditingText(e.target.value)}
                            autoFocus
                            className={`min-h-[135px] w-full rounded-xl border p-3 text-base leading-relaxed focus:outline-none sm:min-h-[150px] sm:text-[17px] ${
                              isLight
                                ? "border-sky-400/60 bg-slate-50 text-slate-900"
                                : "border-cyan-400/40 bg-black/40 text-white"
                            }`}
                          />
                          <div className="flex justify-end gap-2">
                            <button
                              type="button"
                              onClick={() => setEditingId(null)}
                              className={`rounded-full px-3.5 py-1.5 text-xs font-medium sm:text-sm ${
                                isLight
                                  ? "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                                  : "text-slate-400 hover:text-white"
                              }`}
                            >
                              Annulla
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleUpdate(memory.id)}
                              disabled={isUpdating || !editingText.trim()}
                              className="inline-flex items-center gap-1.5 rounded-full bg-[#2CA568] px-4 py-1.5 text-xs font-semibold text-white shadow-sm transition hover:bg-[#25905A] disabled:opacity-50 sm:text-sm"
                            >
                              {isUpdating ? (
                                <>
                                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                  <span>Salvataggio…</span>
                                </>
                              ) : (
                                <>
                                  <Check className="h-3.5 w-3.5" />
                                  <span>Salva modifiche</span>
                                </>
                              )}
                            </button>
                          </div>
                        </div>
                      ) : (
                        <p
                          className={`text-base leading-relaxed sm:text-[17px] ${
                            isLight ? "text-slate-800" : "text-slate-100"
                          }`}
                        >
                          <HighlightText text={memory.raw_text} query={input} isLight={isLight} />
                        </p>
                      )}

                      {/* Extracted Entity Chips */}
                      {(memory.remind_at ||
                        memory.extracted?.items?.length > 0 ||
                        memory.extracted?.from_location ||
                        memory.extracted?.to_locations?.length > 0 ||
                        memory.extracted?.tags?.length > 0) && (
                        <div
                          className={`mt-3.5 flex flex-wrap items-center gap-1.5 border-t pt-3 ${
                            isLight ? "border-slate-200/80" : "border-white/[0.06]"
                          }`}
                        >
                          {memory.remind_at && (
                            <>
                              <span
                                className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-0.5 text-xs font-medium ${
                                  memory.completed_at
                                    ? isLight
                                      ? "border-emerald-300 bg-emerald-50 text-emerald-800"
                                      : "border-emerald-400/25 bg-emerald-500/10 text-emerald-200"
                                    : isLight
                                    ? "border-amber-300 bg-amber-50 text-amber-800"
                                    : "border-amber-400/30 bg-amber-500/10 text-amber-200"
                                }`}
                              >
                                <BellRing className="h-3.5 w-3.5" />
                                {formatDateTime(memory.remind_at).full}
                                {memory.completed_at ? " · Fatto ✓" : ""}
                              </span>
                              {!memory.completed_at && (
                                <button
                                  type="button"
                                  onClick={() => void handleReminderAction(memory.id, "complete")}
                                  className="inline-flex items-center gap-1 rounded-full bg-[#2CA568] px-2.5 py-0.5 text-xs font-semibold text-white shadow-sm transition hover:bg-[#25905A]"
                                >
                                  <Check className="h-3 w-3" />
                                  Fatto
                                </button>
                              )}
                            </>
                          )}
                          {memory.extracted.items?.map((item, idx) => (
                            <span
                              key={`${item.name}-${idx}`}
                              className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-0.5 text-xs font-medium ${
                                isLight
                                  ? "border-indigo-300 bg-indigo-50 text-indigo-800"
                                  : "border-indigo-400/25 bg-indigo-500/10 text-indigo-200"
                              }`}
                            >
                              <Package className={`h-3.5 w-3.5 ${isLight ? "text-indigo-600" : "text-indigo-300"}`} />
                              {item.qty ? `${item.qty}× ` : ""}
                              {item.name}
                            </span>
                          ))}

                          {(memory.extracted.from_location ||
                            memory.extracted.to_locations?.length > 0) && (
                            <span
                              className={`inline-flex flex-wrap items-center gap-1 rounded-lg border px-2.5 py-0.5 text-xs font-medium ${
                                isLight
                                  ? "border-sky-300 bg-sky-50 text-sky-800"
                                  : "border-cyan-400/25 bg-cyan-500/10 text-cyan-200"
                              }`}
                            >
                              <MapPin className={`h-3.5 w-3.5 ${isLight ? "text-sky-600" : "text-cyan-300"}`} />
                              {memory.extracted.from_location && (
                                <span>Da: {memory.extracted.from_location}</span>
                              )}
                              {memory.extracted.from_location &&
                                memory.extracted.to_locations?.length > 0 && (
                                  <ArrowRight className={`h-3.5 w-3.5 ${isLight ? "text-sky-600" : "text-cyan-400"}`} />
                                )}
                              {memory.extracted.to_locations?.length > 0 && (
                                <span>
                                  A: {memory.extracted.to_locations.join(", ")}
                                </span>
                              )}
                            </span>
                          )}

                          {memory.extracted.tags?.map((tag) => (
                            <span
                              key={tag}
                              className={`inline-flex items-center gap-0.5 rounded-lg border px-2.5 py-0.5 text-xs font-medium ${
                                isLight
                                  ? "border-slate-200 bg-slate-100 text-slate-700"
                                  : "border-white/10 bg-white/[0.04] text-slate-300"
                              }`}
                            >
                              <Hash className="h-3 w-3 opacity-70" />
                              {tag}
                            </span>
                          ))}
                        </div>
                      )}
                    </motion.article>
                  );
                })}
              </AnimatePresence>
            </div>
          )}
        </section>
      </main>
    </div>
  );
}
