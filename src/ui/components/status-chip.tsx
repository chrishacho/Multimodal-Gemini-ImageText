import { clsx } from "clsx";

type StatusChipProps = {
  label: string;
  status: "success" | "warning" | "danger" | "neutral" | "running";
};

const styles: Record<StatusChipProps["status"], string> = {
  success: "bg-emerald-50 text-emerald-700 border-emerald-200",
  warning: "bg-amber-50 text-amber-700 border-amber-200",
  danger: "bg-rose-50 text-rose-700 border-rose-200",
  neutral: "bg-neutral-100 text-neutral-700 border-neutral-200",
  running: "bg-sky-50 text-sky-700 border-sky-200",
};

export function StatusChip({ label, status }: StatusChipProps) {
  return (
    <span className={clsx("inline-flex items-center rounded-full border px-2.5 py-1 text-xs font-medium", styles[status])}>
      {label}
    </span>
  );
}
