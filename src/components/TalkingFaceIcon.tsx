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
  className = "h-10 w-10",
}: TalkingFaceIconProps) {
  const isListening = state === "listening";
  const isThinking = state === "thinking";
  const isSpeaking = state === "speaking";
  const isActive = isListening || isThinking || isSpeaking;

  const badgeFill = isListening ? "#E11D48" : "#2CA568";

  return (
    <svg
      viewBox="0 0 120 120"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      {/* Warm Ochre Squircle */}
      <rect width="120" height="120" rx="34" fill="#E2AD44" />

      {/* Shoulders */}
      <path
        d="M22 120C22 95 38 82 60 82C82 82 98 95 98 120H22Z"
        fill="#25344F"
      />

      {/* Neck */}
      <rect x="52" y="68" width="16" height="18" rx="7" fill="#E8B99B" />

      {/* Faceless Head */}
      <rect x="40" y="32" width="40" height="44" rx="20" fill="#F2C8AD" />

      {/* Hair */}
      <path
        d="M40 49C40 35 49 27 60 27C71 27 80 35 80 48C74 41 67 39 60 39C52 39 45 43 40 49Z"
        fill="#24292F"
      />

      {/* Floating Green Voice Badge */}
      <circle cx="94" cy="94" r="16" fill={badgeFill} />

      {/* Animated Equalizer Bars */}
      <motion.rect
        x="86"
        y="91"
        width="3.5"
        height="7"
        rx="1.75"
        fill="#F4F1EA"
        animate={
          isActive
            ? { height: [7, 13, 6, 11, 7], y: [91, 88, 91.5, 89, 91] }
            : { opacity: [0.85, 1, 0.85] }
        }
        transition={{
          duration: isListening ? 0.5 : 1.4,
          repeat: Infinity,
          ease: "easeInOut",
        }}
      />
      <motion.rect
        x="92.25"
        y="87"
        width="3.5"
        height="15"
        rx="1.75"
        fill="#F4F1EA"
        animate={
          isActive
            ? { height: [15, 7, 16, 9, 15], y: [87, 91, 86.5, 90, 87] }
            : { opacity: [0.9, 1, 0.9] }
        }
        transition={{
          duration: isListening ? 0.5 : 1.4,
          delay: 0.12,
          repeat: Infinity,
          ease: "easeInOut",
        }}
      />
      <motion.rect
        x="98.5"
        y="90"
        width="3.5"
        height="9"
        rx="1.75"
        fill="#F4F1EA"
        animate={
          isActive
            ? { height: [9, 15, 7, 12, 9], y: [90, 87, 91, 88.5, 90] }
            : { opacity: [0.85, 1, 0.85] }
        }
        transition={{
          duration: isListening ? 0.5 : 1.4,
          delay: 0.24,
          repeat: Infinity,
          ease: "easeInOut",
        }}
      />
    </svg>
  );
}
