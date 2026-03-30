import type { PropsWithChildren } from "react";
import { clsx } from "clsx";

type CardProps = PropsWithChildren<{
  className?: string;
}>;

export function Card({ children, className }: CardProps) {
  return (
    <section
      className={clsx(
        "rounded-2xl border border-neutral-200 bg-white/90 p-5 shadow-[0_1px_2px_rgba(0,0,0,0.04),0_16px_48px_rgba(15,23,42,0.06)] backdrop-blur-sm",
        className,
      )}
    >
      {children}
    </section>
  );
}

export function CardTitle({ children }: PropsWithChildren) {
  return <h3 className="text-sm font-semibold tracking-wide text-neutral-900">{children}</h3>;
}

export function CardSubtle({ children }: PropsWithChildren) {
  return <p className="text-sm leading-relaxed text-neutral-600">{children}</p>;
}
