"use client";

import React, { useState } from "react";

interface MascotBubbleProps {
  src: string;
  alt: string;
  message: string;
  title?: string;
  position?: "bottom-right" | "inline";
  size?: "md" | "lg";
  tips?: string[];
  className?: string;
}

/**
 * Living Warvis pixel mascot companion with a crisp comic/RPG speech bubble.
 * Clicking the mascot cycles through tips or toggles the speech bubble.
 */
export function MascotBubble({
  src,
  alt,
  message,
  title = "Warvis AI",
  position = "bottom-right",
  size = "lg",
  tips,
  className = "",
}: MascotBubbleProps) {
  const [open, setOpen] = useState(true);
  const [tipIndex, setTipIndex] = useState(0);

  const allMessages = tips && tips.length > 0 ? tips : [message];
  const currentText = allMessages[tipIndex % allMessages.length] || message;

  const handleClick = () => {
    if (!open) {
      setOpen(true);
      return;
    }
    if (allMessages.length > 1) {
      setTipIndex((i) => (i + 1) % allMessages.length);
    } else {
      setOpen(false);
    }
  };

  if (position === "inline") {
    return (
      <div className={`flex items-end gap-3 ${className}`}>
        <button
          type="button"
          onClick={handleClick}
          className="shrink-0 group focus:outline-none"
          title="Klik maskot untuk tips berikutnya"
        >
          <img
            src={src}
            alt={alt}
            className={`${
              size === "lg" ? "w-24 h-24 sm:w-28 sm:h-28" : "w-16 h-16 sm:w-20 sm:h-20"
            } object-contain animate-mascot-float drop-shadow-[0_4px_0_rgba(0,20,47,0.3)] group-hover:scale-105 transition-transform`}
          />
        </button>
        {open && (
          <div className="relative bg-white border-2 border-light-primary rounded-md px-3.5 py-2.5 pixel-shadow animate-bubble-pop max-w-md">
            {/* Pixel speech tail pointing left */}
            <span
              aria-hidden="true"
              className="hidden sm:block absolute -left-[10px] bottom-4 w-4 h-4 bg-white border-l-2 border-b-2 border-light-primary rotate-45"
            />
            <div className="flex items-center justify-between gap-2 mb-0.5">
              <span className="px-1.5 py-0.5 bg-light-secondary-container text-light-on-secondary-container border border-light-primary rounded-sm font-mono text-[9px] font-bold uppercase">
                {title}
              </span>
              {allMessages.length > 1 && (
                <span className="font-mono text-[9px] text-light-on-surface-variant">
                  klik maskot ({(tipIndex % allMessages.length) + 1}/{allMessages.length})
                </span>
              )}
            </div>
            <p className="font-body text-[12px] text-light-primary leading-snug">{currentText}</p>
          </div>
        )}
      </div>
    );
  }

  // Floating bottom-right lively companion (like a cozy RPG shopkeeper assistant!)
  return (
    <div
      className={`fixed bottom-4 right-4 z-30 flex items-end gap-2 print:hidden ${className}`}
    >
      {open && (
        <div className="relative mb-5 max-w-[260px] bg-white border-2 border-light-primary rounded-md p-3 pixel-shadow animate-bubble-pop">
          {/* Speech bubble tail pointing right toward mascot */}
          <span
            aria-hidden="true"
            className="absolute -right-[9px] bottom-4 w-4 h-4 bg-white border-r-2 border-t-2 border-light-primary rotate-45"
          />
          <button
            type="button"
            onClick={() => setOpen(false)}
            aria-label="Tutup pesan maskot"
            className="absolute -top-2.5 -left-2.5 w-5 h-5 bg-light-primary text-light-secondary-container border border-white rounded-sm font-mono text-[10px] font-bold flex items-center justify-center hover:bg-light-error"
          >
            ×
          </button>
          <p className="font-mono text-[9px] font-bold uppercase text-light-secondary mb-0.5">
            {title}
          </p>
          <p className="font-body text-[12px] text-light-primary leading-snug font-medium">
            {currentText}
          </p>
          {allMessages.length > 1 && (
            <p className="font-mono text-[9px] text-light-on-surface-variant mt-1 text-right">
              klik maskot → tip berikutnya
            </p>
          )}
        </div>
      )}

      <button
        type="button"
        onClick={handleClick}
        aria-label={alt}
        className="shrink-0 group focus:outline-none relative"
      >
        {!open && (
          <span className="absolute -top-1 -left-1 w-5 h-5 bg-light-secondary-container text-light-on-secondary-container border-2 border-light-primary rounded-sm font-mono text-[10px] font-bold flex items-center justify-center">
            !
          </span>
        )}
        <img
          src={src}
          alt={alt}
          className="w-24 h-24 sm:w-28 sm:h-28 object-contain animate-mascot-float drop-shadow-[0_6px_0_rgba(0,20,47,0.35)] group-hover:scale-110 transition-transform"
        />
      </button>
    </div>
  );
}
