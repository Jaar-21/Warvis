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
        "fixed inset-0 z-[100] flex items-end justify-center bg-black/50 p-0 sm:items-center sm:p-4",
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
          "w-full max-h-[90vh] overflow-y-auto bg-light-surface-container-lowest",
          "border-2 border-light-primary rounded-t-md sm:rounded-md pixel-shadow-lg",
          "sm:max-w-lg",
          className,
        ].join(" ")}
      >
        <div className="flex items-start justify-between gap-3 border-b-2 border-light-primary p-4">
          <div className="min-w-0">
            <h2 id={titleId} className="font-headline text-[16px] font-bold text-light-primary">
              {title}
            </h2>
            {description && (
              <div id={descriptionId} className="mt-1 font-body text-[12px] text-light-on-surface-variant">
                {description}
              </div>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={closeLabel}
            className="inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center border-2 border-light-primary rounded-md bg-light-surface-container-lowest text-light-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-secondary-container focus-visible:ring-offset-2"
          >
            <MaterialIcon name="close" className="material-symbols-outlined text-[20px]" />
          </button>
        </div>
        <div className="p-4">{children}</div>
        {footer && <div className="border-t-2 border-light-primary p-4">{footer}</div>}
      </div>
    </div>,
    document.body
  );
}
