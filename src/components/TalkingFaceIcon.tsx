"use client";

import React from "react";
import { motion } from "framer-motion";

export type TalkingFaceState = "idle" | "listening" | "thinking" | "speaking";

interface TalkingFaceIconProps {
  state?: TalkingFaceState;
  className?: string;
  isLight?: boolean;
}

export default function TalkingFaceIcon({
  state = "idle",
  className = "h-6 w-6",
  isLight = false,
}: TalkingFaceIconProps) {
  const isActive = state !== "idle";
  const waveColor =
    state === "listening" ? "#f43f5e" : isLight ? "#0284c7" : "#38bdf8";

  return (
    <svg
      viewBox="0 0 64 64"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id="faceStroke" x1="10" y1="10" x2="42" y2="54" gradientUnits="userSpaceOnUse">
          <stop stopColor={isLight ? "#0f172a" : "#F8FAFC"} />
          <stop offset="0.6" stopColor={isLight ? "#4f46e5" : "#A5B4FC"} />
          <stop offset="1" stopColor={isLight ? "#0284c7" : "#38BDF8"} />
        </linearGradient>
      </defs>

      {/* Minimalist Side-Profile Face */}
      <motion.path
        d="M17 53V44.5C12.5 40.5 10 34.5 10 27.5C10 17 17.8 10 27.5 10C34.2 10 39.2 13.5 41.2 18.8L44.8 25.5C45.6 27 44.8 28.8 43.1 29.2L40.8 29.7V32.4C40.8 33.4 41.5 34.2 42.3 34.8C41.4 36.2 40.4 37.3 40.4 38.7C40.4 42.4 37.6 45 33.2 45H29.5V53"
        stroke="url(#faceStroke)"
        strokeWidth="3.2"
        strokeLinecap="round"
        strokeLinejoin="round"
        animate={
          state === "thinking"
            ? { opacity: [0.7, 1, 0.7] }
            : { opacity: 1 }
        }
        transition={{ duration: 1.2, repeat: state === "thinking" ? Infinity : 0 }}
      />

      {/* Minimal Eye */}
      <circle cx="32.5" cy="23.5" r="2" fill={isLight ? "#0284c7" : "#E0F2FE"} />

      {/* Sound Wave 1 (inner) */}
      <motion.path
        d="M47 29C48.8 31.2 48.8 35.8 47 38"
        stroke={waveColor}
        strokeWidth="2.6"
        strokeLinecap="round"
        animate={
          isActive
            ? { opacity: [0.35, 1, 0.35], scale: [0.95, 1.06, 0.95] }
            : { opacity: [0.5, 0.9, 0.5] }
        }
        transition={{
          duration: state === "listening" ? 0.65 : 2.2,
          repeat: Infinity,
          ease: "easeInOut",
        }}
      />

      {/* Sound Wave 2 (middle) */}
      <motion.path
        d="M52 25.5C55 29.5 55 37.5 52 41.5"
        stroke={waveColor}
        strokeWidth="2.6"
        strokeLinecap="round"
        animate={
          isActive
            ? { opacity: [0.25, 1, 0.25], scale: [0.94, 1.08, 0.94] }
            : { opacity: [0.3, 0.75, 0.3] }
        }
        transition={{
          duration: state === "listening" ? 0.65 : 2.2,
          delay: 0.16,
          repeat: Infinity,
          ease: "easeInOut",
        }}
      />

      {/* Sound Wave 3 (outer) */}
      <motion.path
        d="M57 22C61 27.8 61 39.2 57 45"
        stroke={waveColor}
        strokeWidth="2.4"
        strokeLinecap="round"
        animate={
          isActive
            ? { opacity: [0.15, 0.95, 0.15], scale: [0.92, 1.1, 0.92] }
            : { opacity: [0.15, 0.5, 0.15] }
        }
        transition={{
          duration: state === "listening" ? 0.65 : 2.2,
          delay: 0.32,
          repeat: Infinity,
          ease: "easeInOut",
        }}
      />
    </svg>
  );
}
