import type { EventType } from "./types";

let sharedAudioCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === "undefined") return null;
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext })
      .webkitAudioContext;
  if (!AudioCtx) return null;
  if (!sharedAudioCtx) {
    sharedAudioCtx = new AudioCtx();
  }
  if (sharedAudioCtx.state === "suspended") {
    void sharedAudioCtx.resume();
  }
  return sharedAudioCtx;
}

function playTone(
  ctx: AudioContext,
  freq: number,
  startOffset: number,
  duration: number,
  gainPeak = 0.08,
  type: OscillatorType = "sine"
) {
  const now = ctx.currentTime + startOffset;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();

  osc.type = type;
  osc.frequency.setValueAtTime(freq, now);

  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.exponentialRampToValueAtTime(gainPeak, now + 0.015);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

  osc.connect(gain);
  gain.connect(ctx.destination);

  osc.start(now);
  osc.stop(now + duration + 0.02);
}

export function playArchiveSound(eventType: EventType = "note"): void {
  const ctx = getAudioContext();
  if (!ctx) return;

  try {
    if (eventType === "move") {
      // Smooth 3-step rising marimba arpeggio
      playTone(ctx, 523.25, 0, 0.22, 0.06, "sine"); // C5
      playTone(ctx, 659.25, 0.07, 0.24, 0.06, "sine"); // E5
      playTone(ctx, 783.99, 0.14, 0.32, 0.07, "triangle"); // G5
    } else if (eventType === "reminder") {
      // Warm soft bell chime
      playTone(ctx, 659.25, 0, 0.3, 0.065, "sine"); // E5
      playTone(ctx, 987.77, 0.09, 0.42, 0.055, "sine"); // B5
    } else {
      // Cozy 2-note marimba pop
      playTone(ctx, 523.25, 0, 0.2, 0.065, "sine"); // C5
      playTone(ctx, 783.99, 0.08, 0.28, 0.06, "sine"); // G5
    }
  } catch {
    // Ignore audio errors if blocked by autoplay policy
  }
}
