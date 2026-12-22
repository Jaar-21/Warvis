import React from "react";

export type StatusBadgeVariant =
  | "success"
  | "warning"
  | "danger"
  | "neutral"
  | "primary";

export interface StatusBadgeProps extends React.HTMLAttributes<HTMLSpanElement> {
  variant?: StatusBadgeVariant;
}

export function StatusBadge({
  variant = "neutral",
  className = "",
  children,
  ...props
}: StatusBadgeProps) {
  const variants: Record<StatusBadgeVariant, string> = {
    success:
      "bg-success-container text-on-success-container border-success",
    warning:
      "bg-warning-container text-on-warning-container border-warning",
    danger:
      "bg-light-error-container text-light-on-error-container border-light-error",
    neutral:
      "bg-light-surface-container text-light-primary border-light-primary",
    primary:
      "bg-light-primary text-light-secondary-container border-light-primary",
  };

  return (
    <span
      className={[
        "inline-flex min-h-6 items-center px-2 py-0.5 border rounded-sm",
        "font-mono text-[12px] font-bold leading-none tabular-nums",
        variants[variant],
        className,
      ].join(" ")}
      {...props}
    >
      {children}
    </span>
  );
}
