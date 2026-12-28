"use client";
import { MaterialIcon } from "@/components/ui/MaterialIcon";

export function ThemeToggleIcon({ isDark }: { isDark: boolean }) {
  return (
    <span
      aria-hidden="true"
      className="relative inline-flex h-6 w-6 items-center justify-center"
    >
      <span
        className={`absolute inset-0 flex items-center justify-center transition-all duration-300 ease-[cubic-bezier(0.34,1.56,0.64,1)] motion-reduce:transition-none ${
          isDark
            ? "rotate-0 scale-100 opacity-100"
            : "rotate-90 scale-0 opacity-0"
        }`}
      >
        <MaterialIcon name="light_mode" className="material-symbols-outlined text-[20px]" />
      </span>
      <span
        className={`absolute inset-0 flex items-center justify-center transition-all duration-300 ease-[cubic-bezier(0.34,1.56,0.64,1)] motion-reduce:transition-none ${
          isDark
            ? "-rotate-90 scale-0 opacity-0"
            : "rotate-0 scale-100 opacity-100"
        }`}
      >
        <MaterialIcon name="dark_mode" className="material-symbols-outlined text-[20px]" />
      </span>
    </span>
  );
}
