import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/**
 * The logo's arch ("doorway") as a panel: mint gradient, one inner outline
 * arch and an amber dot at the apex. It is one graphic, so it carries a single
 * accessible name (`label`) and the visible text inside stays `aria-hidden`.
 * Used in the Jobs hero (result count) and on the Job detail hero (confirmed).
 */
export function ArchPanel({
  label,
  children,
  className,
}: {
  label: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div role="img" aria-label={label} data-arch-panel="true" className={cn("relative", className)}>
      <div
        aria-hidden="true"
        data-jobs-gradient="true"
        className="jobs-arch absolute inset-0"
        style={{
          backgroundImage:
            "linear-gradient(180deg, var(--jobs-arch-from) 0%, var(--jobs-arch-mid) 55%, var(--jobs-arch-to) 100%)",
          backgroundColor: "var(--jobs-arch-mid)",
          boxShadow: "0 34px 80px var(--home-arch-shadow)",
        }}
      />
      <div
        aria-hidden="true"
        data-jobs-gradient="true"
        className="jobs-arch-inner absolute inset-x-[7%] bottom-[7%] top-[5%]"
      />
      <span
        aria-hidden="true"
        data-jobs-glow="true"
        className="absolute left-1/2 top-[8%] size-3.5 -translate-x-1/2 rounded-full bg-[var(--jobs-arch-dot)] shadow-[0_0_0_6px_color-mix(in_oklab,var(--jobs-arch-dot)_30%,transparent),0_0_24px_var(--jobs-arch-dot)] sm:size-[18px]"
      />
      <div
        aria-hidden="true"
        className="relative flex h-full flex-col items-center justify-center px-5 text-center text-[color:var(--jobs-arch-fg)]"
      >
        {children}
      </div>
    </div>
  );
}
