"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { MaterialIcon } from "@/components/ui/MaterialIcon";
import { formatDateId } from "@/lib/utils";

export type DateRangePreset = "7d" | "30d" | "all" | "custom";

const MONTH_NAMES = [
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
const DAY_NAMES = ["Sen", "Sel", "Rab", "Kam", "Jum", "Sab", "Min"];

function toDateKey(year: number, month: number, day: number) {
  return `${year}-${String(month + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

export function PixelDateRangeBar({
  range,
  startDate,
  endDate,
  onSelectPreset,
  onSelectRange,
  className = "",
}: {
  range: DateRangePreset;
  startDate: string;
  endDate: string;
  onSelectPreset: (preset: DateRangePreset) => void;
  onSelectRange: (start: string, end: string) => void;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const [mounted, setMounted] = useState(false);
  const [pickStep, setPickStep] = useState<"start" | "end">("start");
  const [calYear, setCalYear] = useState(() => new Date().getFullYear());
  const [calMonth, setCalMonth] = useState(() => new Date().getMonth());

  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const popupRef = useRef<HTMLDivElement | null>(null);
  const [coords, setCoords] = useState<{ top: number; left: number }>({
    top: 0,
    left: 0,
  });

  useEffect(() => {
    setMounted(true);
  }, []);

  const updatePosition = () => {
    const el = triggerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const popupW = Math.min(330, window.innerWidth - 16);
    const left = Math.max(8, Math.min(rect.right - popupW, window.innerWidth - popupW - 8));
    const top = Math.min(window.innerHeight - 360, rect.bottom + 8);
    setCoords({ top: Math.max(8, top), left });
  };

  useEffect(() => {
    if (!open) return;
    updatePosition();

    const handleMouseDown = (e: MouseEvent) => {
      const t = e.target as Node | null;
      if (triggerRef.current?.contains(t) || popupRef.current?.contains(t)) return;
      setOpen(false);
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    const handleScrollOrResize = () => updatePosition();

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

  const calendarCells = useMemo(() => {
    const first = new Date(calYear, calMonth, 1);
    const startOffset = (first.getDay() + 6) % 7;
    const totalDays = new Date(calYear, calMonth + 1, 0).getDate();
    const cells: Array<{ key: string; day: number | null }> = [];
    for (let i = 0; i < startOffset; i++) {
      cells.push({ key: `pad-${i}`, day: null });
    }
    for (let d = 1; d <= totalDays; d++) {
      cells.push({ key: toDateKey(calYear, calMonth, d), day: d });
    }
    return cells;
  }, [calYear, calMonth]);

  const handlePickDate = (dateKey: string) => {
    if (pickStep === "start") {
      const nextEnd = dateKey > endDate ? dateKey : endDate;
      onSelectRange(dateKey, nextEnd);
      onSelectPreset("custom");
      setPickStep("end");
    } else {
      const [s, e] = dateKey < startDate ? [dateKey, startDate] : [startDate, dateKey];
      onSelectRange(s, e);
      onSelectPreset("custom");
      setPickStep("start");
      setOpen(false);
    }
  };

  const isDateMode = range === "all" || range === "custom";
  const todayIso = useMemo(() => {
    const now = new Date();
    return toDateKey(now.getFullYear(), now.getMonth(), now.getDate());
  }, []);

  return (
    <div className={`flex flex-wrap items-center gap-2 ${className}`}>
      <div
        className="inline-flex items-center gap-1 p-1 bg-light-surface-container-low border-2 border-[#00142F] dark:border-slate-500 rounded-sm shadow-[2px_2px_0_#00142F]"
        role="group"
        aria-label="Rentang waktu"
      >
        {(
          [
            { id: "7d", label: "7 Hari" },
            { id: "30d", label: "30 Hari" },
          ] as const
        ).map((btn) => (
          <button
            key={btn.id}
            type="button"
            onClick={() => {
              onSelectPreset(btn.id);
              setOpen(false);
            }}
            className={`min-h-8 px-3 py-1 rounded-sm font-mono text-[11px] font-bold transition-all cursor-pointer ${
              range === btn.id
                ? "bg-[#FDCC22] text-[#00142F] border-2 border-[#00142F] shadow-[2px_2px_0_#00142F]"
                : "bg-transparent text-[#00142F] dark:text-slate-200 border-2 border-transparent hover:bg-white/70"
            }`}
          >
            {btn.label}
          </button>
        ))}

        <button
          ref={!isDateMode ? triggerRef : undefined}
          type="button"
          onClick={() => {
            if (!isDateMode) {
              onSelectPreset("all");
            }
            setPickStep("start");
            setOpen((v) => !v);
          }}
          className={`min-h-8 px-3 py-1 rounded-sm font-mono text-[11px] font-bold transition-all cursor-pointer ${
            isDateMode
              ? "bg-[#FDCC22] text-[#00142F] border-2 border-[#00142F] shadow-[2px_2px_0_#00142F]"
              : "bg-transparent text-[#00142F] dark:text-slate-200 border-2 border-transparent hover:bg-white/70"
          }`}
        >
          Pilih Tanggal
        </button>
      </div>

      {isDateMode && (
        <button
          ref={triggerRef}
          type="button"
          onClick={() => setOpen((v) => !v)}
          className="inline-flex items-center gap-2 bg-white dark:bg-[#0D1629] text-[#00142F] dark:text-white border-2 border-[#00142F] dark:border-slate-500 rounded-sm px-3 py-1.5 min-h-10 font-mono text-[11px] font-bold shadow-[2px_2px_0_#00142F] hover:bg-[#FEF9C3] dark:hover:bg-slate-800 active:translate-x-[1px] active:translate-y-[1px] active:shadow-none transition-all cursor-pointer"
        >
          <MaterialIcon name="calendar_month" className="material-symbols-outlined text-[16px]" />
          <span>
            {range === "all"
              ? "Semua Tanggal"
              : `${formatDateId(startDate)} – ${formatDateId(endDate)}`}
          </span>
          <span className="text-[10px]">{open ? "▴" : "▾"}</span>
        </button>
      )}

      {mounted &&
        open &&
        createPortal(
          <div
            ref={popupRef}
            style={{ position: "fixed", top: coords.top, left: coords.left }}
            className="z-[110] w-[310px] sm:w-[330px] bg-white dark:bg-[#0D1629] border-2 border-[#00142F] dark:border-slate-500 rounded-sm shadow-[6px_6px_0_#00142F] dark:shadow-[6px_6px_0_#030712] overflow-hidden"
          >
            <div className="px-3.5 py-2.5 bg-[#00142F] dark:bg-[#060C18] text-white border-b-2 border-[#00142F] dark:border-slate-500 flex items-center justify-between">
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
                className="w-8 h-8 inline-flex items-center justify-center bg-white text-[#00142F] border-2 border-[#00142F] rounded-sm font-mono text-[14px] font-bold shadow-[2px_2px_0_#000000] hover:bg-[#FDCC22] cursor-pointer"
              >
                ‹
              </button>
              <span className="font-headline text-[14px] font-extrabold text-white">
                {MONTH_NAMES[calMonth]} {calYear}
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
                className="w-8 h-8 inline-flex items-center justify-center bg-white text-[#00142F] border-2 border-[#00142F] rounded-sm font-mono text-[14px] font-bold shadow-[2px_2px_0_#000000] hover:bg-[#FDCC22] cursor-pointer"
              >
                ›
              </button>
            </div>

            {/* Quick Presets: Semua & Hari Ini */}
            <div className="px-3 py-2 bg-[#F8FAFC] dark:bg-[#0B1120] border-b border-[#00142F]/20 dark:border-slate-700 flex items-center justify-between gap-2 font-mono text-[10px] font-bold">
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    onSelectPreset("all");
                    setOpen(false);
                  }}
                  className={`px-2 py-1 rounded-sm border-2 border-[#00142F] cursor-pointer transition-all ${
                    range === "all"
                      ? "bg-[#FDCC22] text-[#00142F] shadow-[2px_2px_0_#00142F]"
                      : "bg-white dark:bg-[#111C35] text-[#00142F] dark:text-slate-200 hover:bg-[#FEF9C3]"
                  }`}
                >
                  Semua
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onSelectRange(todayIso, todayIso);
                    onSelectPreset("custom");
                    setPickStep("start");
                    setOpen(false);
                  }}
                  className={`px-2 py-1 rounded-sm border-2 border-[#00142F] cursor-pointer transition-all ${
                    range === "custom" && startDate === todayIso && endDate === todayIso
                      ? "bg-[#FDCC22] text-[#00142F] shadow-[2px_2px_0_#00142F]"
                      : "bg-white dark:bg-[#111C35] text-[#00142F] dark:text-slate-200 hover:bg-[#FEF9C3]"
                  }`}
                >
                  Hari Ini
                </button>
              </div>
              <span className="text-[#00142F] dark:text-slate-300">
                {pickStep === "start" ? "Pilih Mulai" : "Pilih Akhir"}
              </span>
            </div>

            <div className="p-3">
              <div className="grid grid-cols-7 gap-1 mb-1.5">
                {DAY_NAMES.map((d) => (
                  <div
                    key={d}
                    className="text-center font-headline text-[11px] font-bold text-[#00142F] dark:text-slate-300 py-0.5"
                  >
                    {d}
                  </div>
                ))}
              </div>
              <div className="grid grid-cols-7 gap-1">
                {calendarCells.map((cell) => {
                  if (!cell.day) {
                    return <div key={cell.key} className="h-9" />;
                  }
                  const [from, to] =
                    startDate <= endDate ? [startDate, endDate] : [endDate, startDate];
                  const isEdge = range === "custom" && (cell.key === from || cell.key === to);
                  const isInRange = range === "custom" && cell.key > from && cell.key < to;
                  return (
                    <button
                      key={cell.key}
                      type="button"
                      onClick={() => handlePickDate(cell.key)}
                      className={`h-9 rounded-sm font-headline text-[12px] font-extrabold tabular-nums transition-all cursor-pointer ${
                        isEdge
                          ? "bg-[#FDCC22] text-[#00142F] border-2 border-[#00142F] shadow-[2px_2px_0_#00142F]"
                          : isInRange
                          ? "bg-[#FEF9C3] dark:bg-[#FACC15]/20 text-[#00142F] dark:text-[#FDCC22] border-2 border-[#00142F]/70"
                          : "bg-white dark:bg-[#0B1120] text-[#00142F] dark:text-slate-200 border-[1.5px] border-[#00142F] dark:border-slate-500 hover:bg-[#FEF9C3]/70 dark:hover:bg-slate-800"
                      }`}
                    >
                      {cell.day}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>,
          document.body
        )}
    </div>
  );
}
