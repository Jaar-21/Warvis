import React from "react";
import { MaterialIcon } from "@/components/ui/MaterialIcon";

export interface EmptyStateProps {
  title: string;
  description?: React.ReactNode;
  icon?: string;
  action?: React.ReactNode;
  className?: string;
}

export function EmptyState({
  title,
  description,
  icon,
  action,
  className = "",
}: EmptyStateProps) {
  return (
    <div
      className={[
        "p-4 text-center bg-light-surface-container-low",
        "border border-dashed border-light-outline rounded-md",
        "flex flex-col items-center gap-2",
        className,
      ].join(" ")}
    >
      {icon && (
        <MaterialIcon name={icon} className="material-symbols-outlined text-light-primary text-[24px]" />
      )}
      <p className="font-label text-[12px] font-bold text-light-primary">{title}</p>
      {description && (
        <div className="font-body text-[12px] text-light-on-surface-variant">
          {description}
        </div>
      )}
      {action && <div className="mt-1">{action}</div>}
    </div>
  );
}
