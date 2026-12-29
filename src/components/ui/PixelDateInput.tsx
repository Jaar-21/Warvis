"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { MaterialIcon } from "@/components/ui/MaterialIcon";

const MONTH_NAMES_ID = [
  "Januari",
  "Februari",
  "Maret",
  "April",
  "Mei",
  "Juni",
  "Juli",
  "Agustus",
  "September",
  "Oktober",
  "November",
  "Desember",
];
const DAY_NAMES_ID = ["Sen", "Sel", "Rab", "Kam", "Jum", "Sab", "Min"];

function formatShortDate(iso: string) {
  if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return "Pilih tgl";
  const [y, m, d] = iso.split("-");
  return `${d}/${m}/${y}`;
}

export function PixelDateInput({
  value,
  onChange,
  disabled = false,
  ariaLabel,
  alignRight = true,
  openUpward = false,
  className = "",
}: {
  value: string;
  onChange: (next: string) => void;
  disabled?: boolean;
  ariaLabel: string;
  alignRight?: boolean;
  openUpward?: boolean;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const [mounted, setMounted] = useState(false);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const [coords, setCoords] = useState<{
    top: number;
    left: number;
    placeAbove: boolean;
  }>({ top: 0, left: 0, placeAbove: false });

  const initialDate =
    value && /^\d{4}-\d{2}-\d{2}$/.test(value)
      ? new Date(`${value}T00:00:00`)
      : new Date();
  const [calYear, setCalYear] = useState(initialDate.getFullYear());
  const [calMonth, setCalMonth] = useState(initialDate.getMonth());

  useEffect(() => {
    setMounted(true);
  }, []);

  const updatePosition = () => {
    const el = triggerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const popupWidth = 280;
    const popupHeight = 310;
    const gap = 6;

    const spaceBelow = window.innerHeight - rect.bottom;
    const spaceAbove = rect.top;
    const placeAbove =
      openUpward ? spaceAbove >= 220 || spaceAbove > spaceBelow : spaceBelow < popupHeight && spaceAbove > spaceBelow;

    let left = alignRight ? rect.right - popupWidth : rect.left;
    left = Math.max(8, Math.min(left, window.innerWidth - popupWidth - 8));

    const top = placeAbove
      ? Math.max(8, rect.top - gap)
      : Math.min(window.innerHeight - popupHeight - 8, rect.bottom + gap);

    setCoords({ top, left, placeAbove });
  };

  useEffect(() => {
    if (!open) return;
    updatePosition();
    const onResizeOrScroll = () => updatePosition();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        setOpen(false);
        triggerRef.current?.focus();
      }
    };
    window.addEventListener("resize", onResizeOrScroll);
    window.addEventListener("scroll", onResizeOrScroll, true);
    document.addEventListener("keydown", onKeyDown, true);
    return () => {
      window.removeEventListener("resize", onResizeOrScroll);
      window.removeEventListener("scroll", onResizeOrScroll, true);
      document.removeEventListener("keydown", onKeyDown, true);
    };
  }, [open, alignRight, openUpward]);

  const cells = useMemo(() => {
    const first = new Date(calYear, calMonth, 1);
    const offset = (first.getDay() + 6) % 7;
    const total = new Date(calYear, calMonth + 1, 0).getDate();
    const list: Array<{ key: string; day: number | null }> = [];
    for (let i = 0; i < offset; i++) list.push({ key: `p-${i}`, day: null });
    for (let d = 1; d <= total; d++) {
      const key = `${calYear}-${String(calMonth + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
      list.push({ key, day: d });
    }
    return list;
  }, [calYear, calMonth]);

  return (
    <div className={`relative ${className}`}>
      <button
        ref={triggerRef}
        type="button"
        disabled={disabled}
        aria-label={ariaLabel}
        onClick={() => {
          const base =
            value && /^\d{4}-\d{2}-\d{2}$/.test(value)
              ? new Date(`${value}T00:00:00`)
              : new Date();
          setCalYear(base.getFullYear());
          setCalMonth(base.getMonth());
          setOpen((v) => !v);
        }}
        className="w-full min-h-[38px] px-2.5 py-1.5 bg-white dark:bg-[#0B1120] text-[#00142F] dark:text-white border-2 border-[#00142F] dark:border-slate-500 rounded-sm shadow-[2px_2px_0_#00142F] font-mono text-[12px] font-bold flex items-center justify-between gap-1.5 tabular-nums hover:bg-[#FEF9C3]/60 disabled:opacity-60 cursor-pointer"
      >
        <span className="truncate">{formatShortDate(value)}</span>
        <MaterialIcon name="calendar_month" className="material-symbols-outlined text-[16px] shrink-0" />
      </button>

      {mounted &&
        open &&
        !disabled &&
        createPortal(
          <>
            <div
              className="fixed inset-0 z-[90]"
              onClick={() => setOpen(false)}
            />
            <div
              style={{
                position: "fixed",
                top: coords.top,
                left: coords.left,
                transform: coords.placeAbove ? "translateY(-100%)" : undefined,
              }}
              className="z-[100] w-[280px] bg-white dark:bg-[#0D1629] border-2 border-[#00142F] dark:border-slate-500 rounded-sm shadow-[6px_6px_0_#00142F] overflow-hidden"
            >
              <div className="px-3 py-2 bg-[#00142F] text-white border-b-2 border-[#00142F] flex items-center justify-between">
                <button
                  type="button"
                  onClick={() => {
                    if (calMonth === 0) {
                      setCalYear((y) => y - 1);
                      setCalMonth(11);
                    } else {
                      setCalMonth((m) => m - 1);
                    }
                  }}
                  aria-label="Bulan sebelumnya"
                  className="w-7 h-7 inline-flex items-center justify-center bg-white text-[#00142F] border-2 border-[#00142F] rounded-sm font-mono text-[13px] font-bold shadow-[2px_2px_0_#000000] hover:bg-[#FDCC22] cursor-pointer"
                >
                  ‹
                </button>
                <span className="font-headline text-[13px] font-extrabold text-white">
                  {MONTH_NAMES_ID[calMonth]} {calYear}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    if (calMonth === 11) {
                      setCalYear((y) => y + 1);
                      setCalMonth(0);
                    } else {
                      setCalMonth((m) => m + 1);
                    }
                  }}
                  aria-label="Bulan berikutnya"
                  className="w-7 h-7 inline-flex items-center justify-center bg-white text-[#00142F] border-2 border-[#00142F] rounded-sm font-mono text-[13px] font-bold shadow-[2px_2px_0_#000000] hover:bg-[#FDCC22] cursor-pointer"
                >
                  ›
                </button>
              </div>
              <div className="p-2.5">
                <div className="grid grid-cols-7 gap-1 mb-1">
                  {DAY_NAMES_ID.map((d) => (
                    <div
                      key={d}
                      className="text-center font-headline text-[10px] font-bold text-[#00142F] dark:text-slate-300"
                    >
                      {d}
                    </div>
                  ))}
                </div>
                <div className="grid grid-cols-7 gap-1">
                  {cells.map((c) => {
                    if (!c.day) return <div key={c.key} className="h-8" />;
                    const isSelected = c.key === value;
                    return (
                      <button
                        key={c.key}
                        type="button"
                        onClick={() => {
                          onChange(c.key);
                          setOpen(false);
                        }}
                        className={`h-8 rounded-sm font-headline text-[11px] font-extrabold tabular-nums cursor-pointer ${
                          isSelected
                            ? "bg-[#FDCC22] text-[#00142F] border-2 border-[#00142F] shadow-[2px_2px_0_#00142F]"
                            : "bg-white dark:bg-[#0B1120] text-[#00142F] dark:text-slate-200 border-[1.5px] border-[#00142F] dark:border-slate-500 hover:bg-[#FEF9C3]"
                        }`}
                      >
                        {c.day}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          </>,
          document.body
        )}
    </div>
  );
}
