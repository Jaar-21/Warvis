"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { WarvisLoadingStatus } from "@/components/WarvisLoadingStatus";

export function TopProgressBar() {
  const pathname = usePathname();
  const prevPathRef = useRef(pathname);
  const [progress, setProgress] = useState(0);
  const [visible, setVisible] = useState(false);
  const [showPill, setShowPill] = useState(false);
  const trickleRef = useRef<number | null>(null);
  const finishRef = useRef<number | null>(null);
  const safetyRef = useRef<number | null>(null);
  const pillDelayRef = useRef<number | null>(null);

  const clearTimers = useCallback(() => {
    if (trickleRef.current !== null) {
      window.clearInterval(trickleRef.current);
      trickleRef.current = null;
    }
    if (finishRef.current !== null) {
      window.clearTimeout(finishRef.current);
      finishRef.current = null;
    }
    if (safetyRef.current !== null) {
      window.clearTimeout(safetyRef.current);
      safetyRef.current = null;
    }
    if (pillDelayRef.current !== null) {
      window.clearTimeout(pillDelayRef.current);
      pillDelayRef.current = null;
    }
  }, []);

  const startTimeRef = useRef<number>(0);

  const complete = useCallback(() => {
    const elapsed = Date.now() - startTimeRef.current;
    const waitMs = Math.max(0, 260 - elapsed);
    clearTimers();
    finishRef.current = window.setTimeout(() => {
      setProgress(100);
      setShowPill(false);
      finishRef.current = window.setTimeout(() => {
        setVisible(false);
        setProgress(0);
      }, 200);
    }, waitMs);
  }, [clearTimers]);

  const start = useCallback(() => {
    clearTimers();
    startTimeRef.current = Date.now();
    setVisible(true);
    setShowPill(false);
    setProgress(24);
    pillDelayRef.current = window.setTimeout(() => {
      setShowPill(true);
    }, 180);
    trickleRef.current = window.setInterval(() => {
      setProgress((prev) => (prev >= 88 ? prev : Math.min(88, prev + Math.max(2, (90 - prev) * 0.14))));
    }, 160);
    safetyRef.current = window.setTimeout(complete, 8000);
  }, [clearTimers, complete]);

  useEffect(() => {
    if (prevPathRef.current !== pathname) {
      prevPathRef.current = pathname;
      if (visible) {
        const id = window.setTimeout(complete, 0);
        return () => window.clearTimeout(id);
      }
    }
    return undefined;
  }, [pathname, visible, complete]);

  useEffect(() => {
    const handleClick = (event: MouseEvent) => {
      if (
        event.defaultPrevented ||
        event.button !== 0 ||
        event.metaKey ||
        event.ctrlKey ||
        event.shiftKey ||
        event.altKey
      ) {
        return;
      }
      const anchor = (event.target as Element | null)?.closest("a");
      if (!anchor || anchor.hasAttribute("download")) return;
      const target = anchor.getAttribute("target");
      if (target && target !== "_self") return;
      const rawHref = anchor.getAttribute("href");
      if (!rawHref || rawHref.startsWith("#") || rawHref.startsWith("mailto:") || rawHref.startsWith("tel:")) {
        return;
      }
      try {
        const nextUrl = new URL(anchor.href, window.location.href);
        if (nextUrl.origin !== window.location.origin) return;
        if (nextUrl.pathname === window.location.pathname && nextUrl.search === window.location.search) return;
        start();
      } catch {
        // ignore invalid href
      }
    };

    document.addEventListener("click", handleClick, true);
    return () => {
      document.removeEventListener("click", handleClick, true);
      clearTimers();
    };
  }, [start, clearTimers]);

  if (!visible) return null;

  return (
    <>
      <div
        role="progressbar"
        aria-label="Memuat halaman"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(progress)}
        className="pointer-events-none fixed inset-x-0 top-0 z-[200] h-[3.5px] bg-transparent"
      >
        <div
          className="h-full bg-[#FDCC22] shadow-[0_0_6px_rgba(253,204,34,0.85)] transition-[width,opacity] duration-150 ease-out motion-reduce:transition-none"
          style={{ width: `${progress}%`, opacity: progress === 100 ? 0 : 1 }}
        />
      </div>
      {showPill && progress < 100 && (
        <div className="pointer-events-none fixed left-1/2 top-3 z-[201] -translate-x-1/2 max-w-[calc(100vw-24px)]">
          <WarvisLoadingStatus variant="pill" />
        </div>
      )}
    </>
  );
}
