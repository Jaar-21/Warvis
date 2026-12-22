import React from "react";

export interface CardProps extends React.HTMLAttributes<HTMLElement> {
  as?: "article" | "section" | "div";
  elevated?: boolean;
  padding?: "none" | "sm" | "md";
}

export function Card({
  as = "article",
  elevated = true,
  padding = "md",
  className = "",
  children,
  ...props
}: CardProps) {
  const Component = as;
  const paddingClass = padding === "none" ? "" : padding === "sm" ? "p-3" : "p-4";

  return (
    <Component
      className={[
        "bg-[var(--bg-surface)] text-[var(--text-primary)] border-2 border-[var(--border-color)] rounded-md",
        elevated ? "pixel-shadow" : "",
        paddingClass,
        className,
      ]
        .filter(Boolean)
        .join(" ")}
      {...props}
    >
      {children}
    </Component>
  );
}
