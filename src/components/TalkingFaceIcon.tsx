"use client";

import React from "react";
import { motion } from "framer-motion";

export type TalkingFaceState = "idle" | "listening" | "thinking" | "speaking";

interface TalkingFaceIconProps {
  state?: TalkingFaceState;
  className?: string;
  isLight?: boolean;
  animateEntrance?: boolean;
}

export default function TalkingFaceIcon({
  state = "idle",
  className = "h-10 w-10",
  animateEntrance = false,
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
      <defs>
        <clipPath id="squircleClip">
          <rect width="120" height="120" rx="34" />
        </clipPath>
      </defs>

      {/* Warm Ochre Squircle */}
      <rect width="120" height="120" rx="34" fill="#E2AD44" />

      <g clipPath="url(#squircleClip)">
        {/* Shoulders */}
        <motion.path
          d="M22 120C22 95 38 82 60 82C82 82 98 95 98 120H22Z"
          fill="#25344F"
          initial={animateEntrance ? { y: 28, opacity: 0 } : false}
          animate={{ y: 0, opacity: 1 }}
          transition={{ type: "spring", stiffness: 260, damping: 20, delay: 0.1 }}
        />

        {/* Neck */}
        <motion.rect
          x="52"
          y="68"
          width="16"
          height="18"
          rx="7"
          fill="#E8B99B"
          initial={animateEntrance ? { y: 18, opacity: 0 } : false}
          animate={{ y: 0, opacity: 1 }}
          transition={{ type: "spring", stiffness: 280, damping: 20, delay: 0.14 }}
        />

        {/* Faceless Head */}
        <motion.rect
          x="40"
          y="32"
          width="40"
          height="44"
          rx="20"
          fill="#F2C8AD"
          initial={animateEntrance ? { scale: 0.5, y: 12, opacity: 0 } : false}
          animate={{ scale: 1, y: 0, opacity: 1 }}
          transition={{ type: "spring", stiffness: 320, damping: 18, delay: 0.18 }}
          style={{ transformOrigin: "60px 54px" }}
        />

        {/* Hair */}
        <motion.path
          d="M40 49C40 35 49 27 60 27C71 27 80 35 80 48C74 41 67 39 60 39C52 39 45 43 40 49Z"
          fill="#24292F"
          initial={animateEntrance ? { y: -14, opacity: 0 } : false}
          animate={{ y: 0, opacity: 1 }}
          transition={{ type: "spring", stiffness: 300, damping: 18, delay: 0.24 }}
        />
      </g>

      {/* Floating Green Voice Badge */}
      <motion.circle
        cx="94"
        cy="94"
        r="16"
        fill={badgeFill}
        initial={animateEntrance ? { scale: 0 } : false}
        animate={{ scale: 1 }}
        transition={{ type: "spring", stiffness: 380, damping: 16, delay: 0.3 }}
        style={{ transformOrigin: "94px 94px" }}
      />

      {/* Animated Equalizer Bars */}
      <motion.rect
        x="86"
        y="91"
        width="3.5"
        height="7"
        rx="1.75"
        fill="#F4F1EA"
        animate={
          isActive || animateEntrance
            ? { height: [7, 13, 6, 11, 7], y: [91, 88, 91.5, 89, 91] }
            : { opacity: [0.85, 1, 0.85] }
        }
        transition={{
          duration: isListening ? 0.5 : 1.1,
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
          isActive || animateEntrance
            ? { height: [15, 7, 16, 9, 15], y: [87, 91, 86.5, 90, 87] }
            : { opacity: [0.9, 1, 0.9] }
        }
        transition={{
          duration: isListening ? 0.5 : 1.1,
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
          isActive || animateEntrance
            ? { height: [9, 15, 7, 12, 9], y: [90, 87, 91, 88.5, 90] }
            : { opacity: [0.85, 1, 0.85] }
        }
        transition={{
          duration: isListening ? 0.5 : 1.1,
          delay: 0.24,
          repeat: Infinity,
          ease: "easeInOut",
        }}
      />
    </svg>
  );
}
