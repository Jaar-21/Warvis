import React from "react";

export interface PageHeaderProps {
  title: string;
  description?: React.ReactNode;
  actions?: React.ReactNode;
  className?: string;
}

export function PageHeader({
  title,
  description,
  actions,
  className = "",
}: PageHeaderProps) {
  return (
    <header
      className={[
        actions
          ? "flex flex-wrap items-center justify-between gap-2.5 sm:gap-3"
          : "hidden lg:flex flex-wrap items-center justify-between gap-3",
        className,
      ].join(" ")}
    >
      <div className="hidden lg:block min-w-0">
        <h1 className="font-headline text-[28px] xl:text-[30px] font-extrabold tracking-tight text-light-primary leading-tight">
          {title}
        </h1>
        {description && (
          <div className="mt-1 font-body text-[12px] text-light-on-surface-variant">
            {description}
          </div>
        )}
      </div>
      {actions && <div className="w-full lg:w-auto flex flex-wrap items-center gap-2 shrink-0">{actions}</div>}
    </header>
  );
}
