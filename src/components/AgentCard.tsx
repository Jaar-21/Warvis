"use client";

import React from "react";

interface AgentCardProps {
  agentName: string;
  mascotSrc: string;
  mascotAlt: string;
  recommendation: string;
  reason: string;
  badgeText?: string;
  variant?: "navy" | "white";
  action?: React.ReactNode;
}

/**
 * Unified Warvis Multi-Agent Recommendation Banner.
 * Displays the agent's matching pixel mascot, concrete recommendation, and transparent reasoning.
 */
export function AgentCard({
  agentName,
  mascotSrc,
  mascotAlt,
  recommendation,
  reason,
  badgeText,
  variant = "navy",
  action,
}: AgentCardProps) {
  const isNavy = variant === "navy";

  return (
    <section
      className={`border-2 border-light-primary rounded-md p-4 pixel-shadow flex flex-col sm:flex-row sm:items-center gap-3.5 ${
        isNavy
          ? "bg-light-primary text-white pixel-grid-navy"
          : "bg-white text-light-on-surface"
      }`}
    >
      <div className="shrink-0 flex items-center justify-center">
        <img
          src={mascotSrc}
          alt={mascotAlt}
          className={`w-16 h-16 sm:w-[72px] sm:h-[72px] object-contain ${
            isNavy
              ? "drop-shadow-[0_3px_0_rgba(253,204,34,0.85)]"
              : "drop-shadow-[0_3px_0_rgba(0,20,47,0.25)]"
          }`}
          style={{ imageRendering: "pixelated" }}
        />
      </div>

      <div className="flex-1 min-w-0 flex flex-col gap-1">
        <div className="flex flex-wrap items-center gap-2">
          <span
            className={`px-2 py-0.5 rounded-sm font-mono text-[10px] font-bold uppercase ${
              isNavy
                ? "bg-light-secondary-container text-light-on-secondary-container"
                : "bg-light-primary text-light-secondary-container"
            }`}
          >
            {agentName}
          </span>
          {badgeText && (
            <span
              className={`px-1.5 py-0.5 rounded-sm font-mono text-[9px] font-bold border uppercase ${
                isNavy
                  ? "bg-light-primary-container text-light-on-primary-container border-light-on-primary-container/50"
                  : "bg-light-surface-container text-light-primary border-light-primary"
              }`}
            >
              {badgeText}
            </span>
          )}
        </div>

        <h2
          className={`font-headline text-[15px] sm:text-[16px] font-bold leading-snug ${
            isNavy ? "text-light-secondary-container" : "text-light-primary"
          }`}
        >
          {recommendation}
        </h2>

        <p
          className={`font-body text-[12px] leading-relaxed ${
            isNavy ? "text-light-on-primary-container" : "text-light-on-surface-variant"
          }`}
        >
          <strong className={isNavy ? "text-white" : "text-light-primary"}>Alasan:</strong>{" "}
          {reason}
        </p>
      </div>

      {action && <div className="shrink-0">{action}</div>}
    </section>
  );
}
