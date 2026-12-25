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
      "bg-[#4ADE80] text-[#00142F] border-[#00142F]",
    warning:
      "bg-[#FDCC22] text-[#00142F] border-[#00142F]",
    danger:
      "bg-[#FF6B6B] text-[#00142F] border-[#00142F]",
    neutral:
      "bg-[#CBD5E1] text-[#00142F] border-[#00142F]",
    primary:
      "bg-[#00142F] text-[#FDCC22] border-[#00142F]",
  };

  return (
    <span
      className={[
        "inline-flex min-h-6 items-center px-2.5 py-0.5 border-2 rounded-sm shadow-[2px_2px_0_#00142F] dark:shadow-[2px_2px_0_#030712]",
        "font-mono text-[11px] font-bold leading-none tabular-nums",
        variants[variant],
        className,
      ].join(" ")}
      {...props}
    >
      {children}
    </span>
  );
}
