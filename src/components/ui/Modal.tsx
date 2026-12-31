"use client";

import React, { useEffect, useId, useRef } from "react";
import { createPortal } from "react-dom";
import { MaterialIcon } from "@/components/ui/MaterialIcon";

export interface ModalProps {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: React.ReactNode;
  children: React.ReactNode;
  footer?: React.ReactNode;
  closeLabel?: string;
  overlayClassName?: string;
  className?: string;
}

export function Modal({
  open,
  onClose,
  title,
  description,
  children,
  footer,
  closeLabel = "Tutup dialog",
  overlayClassName = "",
  className = "",
}: ModalProps) {
  const dialogRef = useRef<HTMLDivElement>(null);
  const onCloseRef = useRef(onClose);
  const titleId = useId();
  const descriptionId = useId();

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    if (!open) return;

    const previouslyFocused = document.activeElement as HTMLElement | null;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    const getFocusable = () =>
      Array.from(
        dialogRef.current?.querySelectorAll<HTMLElement>(
          'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
        ) ?? []
      ).filter((element) => !element.hasAttribute("hidden"));

    const firstFocusable = getFocusable()[0];
    (firstFocusable ?? dialogRef.current)?.focus();

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        if (event.defaultPrevented) return;
        event.preventDefault();
        onCloseRef.current();
        return;
      }

      if (event.key !== "Tab") return;
      const focusable = getFocusable();
      if (focusable.length === 0) {
        event.preventDefault();
        dialogRef.current?.focus();
        return;
      }

      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };

    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("keydown", handleKeyDown);
      document.body.style.overflow = previousOverflow;
      previouslyFocused?.focus();
    };
  }, [open]);

  if (!open || typeof document === "undefined") return null;

  return createPortal(
    <div
      className={[
        "fixed inset-0 z-[100] flex items-end justify-center bg-black/65 dark:bg-black/75 p-0 sm:items-center sm:p-4",
        overlayClassName,
      ]
        .filter(Boolean)
        .join(" ")}
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={description ? descriptionId : undefined}
        tabIndex={-1}
        className={[
          "w-full max-h-[92dvh] overflow-y-auto overscroll-contain bg-white dark:bg-[#0F1D36] text-[#00142F] dark:text-[#F8FAFC]",
          "border-2 border-[#00142F] dark:border-slate-500 rounded-t-xl sm:rounded-sm shadow-[6px_6px_0_#00142F] dark:shadow-[6px_6px_0_#030712]",
          "sm:max-w-lg",
          className,
        ].join(" ")}
      >
        <div className="sm:hidden flex justify-center pt-2 bg-[#00142F]" aria-hidden="true">
          <span className="h-1 w-10 rounded-full bg-white/35" />
        </div>
        <div className="flex items-start justify-between gap-3 border-b-2 border-[#00142F] dark:border-slate-500 bg-[#00142F] text-white px-4 py-3">
          <div className="min-w-0">
            <h2 id={titleId} className="font-headline text-[15px] sm:text-[16px] font-extrabold text-white leading-snug">
              {title}
            </h2>
            {description && (
              <div id={descriptionId} className="mt-1 font-body text-[12px] text-slate-200 leading-snug">
                {description}
              </div>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={closeLabel}
            className="inline-flex h-10 w-10 sm:h-8 sm:w-8 shrink-0 items-center justify-center border-2 border-black rounded-sm bg-white text-[#00142F] shadow-[2px_2px_0_#000000] hover:bg-[#FDCC22] active:scale-[0.96] transition-transform cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FDCC22]"
          >
            <MaterialIcon name="close" className="material-symbols-outlined text-[18px]" />
          </button>
        </div>
        <div className={`p-4 ${footer ? "" : "pb-[calc(1rem+env(safe-area-inset-bottom))] sm:pb-4"}`}>{children}</div>
        {footer && (
          <div className="border-t-2 border-[#00142F] dark:border-slate-500 px-4 py-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] sm:pb-3 bg-[#F8FAFC] dark:bg-[#0B1120]/70">
            {footer}
          </div>
        )}
      </div>
    </div>,
    document.body
  );
}
