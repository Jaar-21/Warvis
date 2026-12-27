"use client";

import React, { useMemo, useState } from "react";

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

  const selectedLabel = useMemo(() => {
    const found = options.find((o) => o.value === value);
    return found ? found.label : placeholder;
  }, [options, value, placeholder]);

  return (
    <div className={`relative ${className}`}>
      <button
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

      {open && !disabled && (
        <>
          <div className="fixed inset-0 z-30" onClick={() => setOpen(false)} />
          <div className="absolute left-0 right-0 top-full mt-1.5 z-40 max-h-56 overflow-y-auto bg-white dark:bg-[#0D1629] border-2 border-[#00142F] dark:border-slate-500 rounded-sm shadow-[4px_4px_0_#00142F] dark:shadow-[4px_4px_0_#030712] p-1 flex flex-col gap-0.5">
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
          </div>
        </>
      )}
    </div>
  );
}
