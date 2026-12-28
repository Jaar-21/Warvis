"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";

export interface PixelSelectOption {
  value: string;
  label: string;
}

export function PixelSelect({
  value,
  onChange,
  options,
  placeholder = "Pilih...",
  disabled = false,
  ariaLabel,
  className = "",
}: {
  value: string;
  onChange: (nextValue: string) => void;
  options: PixelSelectOption[];
  placeholder?: string;
  disabled?: boolean;
  ariaLabel?: string;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const [mounted, setMounted] = useState(false);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const [coords, setCoords] = useState<{
    top: number;
    left: number;
    width: number;
    placeAbove: boolean;
  }>({ top: 0, left: 0, width: 200, placeAbove: false });

  useEffect(() => {
    setMounted(true);
  }, []);

  const updatePosition = () => {
    const el = triggerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const menuMaxH = 224;
    const gap = 6;
    const spaceBelow = window.innerHeight - rect.bottom;
    const spaceAbove = rect.top;
    const placeAbove = spaceBelow < menuMaxH && spaceAbove > spaceBelow;
    const width = Math.max(rect.width, 160);
    const left = Math.max(8, Math.min(rect.left, window.innerWidth - width - 8));
    const top = placeAbove
      ? Math.max(8, rect.top - gap)
      : Math.min(window.innerHeight - 48, rect.bottom + gap);
    setCoords({ top, left, width, placeAbove });
  };

  useEffect(() => {
    if (!open) return;
    updatePosition();

    const handleMouseDown = (e: MouseEvent) => {
      const target = e.target as Node | null;
      if (
        triggerRef.current?.contains(target) ||
        menuRef.current?.contains(target)
      ) {
        return;
      }
      setOpen(false);
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };

    const handleScrollOrResize = (e: Event) => {
      if (e.type === "scroll" && menuRef.current?.contains(e.target as Node)) {
        return;
      }
      updatePosition();
    };

    document.addEventListener("mousedown", handleMouseDown);
    document.addEventListener("keydown", handleKeyDown);
    window.addEventListener("resize", handleScrollOrResize);
    window.addEventListener("scroll", handleScrollOrResize, true);
    return () => {
      document.removeEventListener("mousedown", handleMouseDown);
      document.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("resize", handleScrollOrResize);
      window.removeEventListener("scroll", handleScrollOrResize, true);
    };
  }, [open]);

  const selectedLabel = useMemo(() => {
    const found = options.find((o) => o.value === value);
    return found ? found.label : placeholder;
  }, [options, value, placeholder]);

  return (
    <div className={`relative ${className}`}>
      <button
        ref={triggerRef}
        type="button"
        disabled={disabled}
        aria-label={ariaLabel}
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className="w-full min-h-[40px] px-3 py-1.5 bg-white dark:bg-[#0B1120] text-[#00142F] dark:text-white border-2 border-[#00142F] dark:border-slate-500 rounded-sm shadow-[2px_2px_0_#00142F] font-body text-sm font-bold flex items-center justify-between gap-2 text-left hover:bg-[#FEF9C3]/60 dark:hover:bg-slate-800 disabled:opacity-60 cursor-pointer"
      >
        <span className="truncate">{selectedLabel}</span>
        <span className="font-mono text-[11px] shrink-0">{open ? "▴" : "▾"}</span>
      </button>

      {mounted &&
        open &&
        !disabled &&
        createPortal(
          <div
            ref={menuRef}
            style={{
              position: "fixed",
              top: coords.top,
              left: coords.left,
              width: coords.width,
              transform: coords.placeAbove ? "translateY(-100%)" : undefined,
            }}
            className="z-[110] max-h-56 overflow-y-auto overscroll-contain bg-white dark:bg-[#0D1629] border-2 border-[#00142F] dark:border-slate-500 rounded-sm shadow-[4px_4px_0_#00142F] dark:shadow-[4px_4px_0_#030712] p-1 flex flex-col gap-0.5"
          >
            {options.map((opt) => {
              const active = opt.value === value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => {
                    onChange(opt.value);
                    setOpen(false);
                  }}
                  className={`w-full px-2.5 py-1.5 rounded-sm text-left font-body text-[13px] font-bold transition-colors cursor-pointer ${
                    active
                      ? "bg-[#FDCC22] text-[#00142F] border-2 border-[#00142F]"
                      : "text-[#00142F] dark:text-slate-100 border-2 border-transparent hover:bg-[#FEF9C3] hover:text-[#00142F] dark:hover:bg-slate-800 dark:hover:text-[#FDCC22]"
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>,
          document.body
        )}
    </div>
  );
}
