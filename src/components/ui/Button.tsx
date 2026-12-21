"use client";

import React from "react";

type ButtonVariant = "primary" | "secondary" | "danger";

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  fullWidth?: boolean;
}

export function Button({
  variant = "primary",
  fullWidth = false,
  type = "button",
  className = "",
  children,
  ...props
}: ButtonProps) {
  const variants: Record<ButtonVariant, string> = {
    primary:
      "bg-light-secondary-container text-light-on-secondary-container border-light-primary hover:bg-dark-secondary",
    secondary:
      "bg-[var(--bg-surface)] text-[var(--text-primary)] border-[var(--border-color)] hover:bg-light-surface-container",
    danger:
      "bg-light-error text-light-on-error border-light-primary hover:bg-light-error-container hover:text-light-on-error-container",
  };

  return (
    <button
      type={type}
      className={[
        "inline-flex min-h-11 items-center justify-center gap-2 px-3.5 py-2",
        "border-2 rounded-md font-label text-[12px] font-bold pixel-shadow-sm",
        "transition-colors disabled:cursor-not-allowed disabled:opacity-60",
        "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-secondary-container",
        "focus-visible:ring-offset-2 focus-visible:ring-offset-light-surface-container-lowest",
        variants[variant],
        fullWidth ? "w-full" : "",
        className,
      ]
        .filter(Boolean)
        .join(" ")}
      {...props}
    >
      {children}
    </button>
  );
}
