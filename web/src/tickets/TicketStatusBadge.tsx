import type { TicketStatus } from "../api";
import { t } from "../i18n";

const CLASSES: Record<TicketStatus, string> = {
  open: "border-sky-400/50 bg-sky-400/10 text-sky-200",
  "in-progress": "border-amber-400/60 bg-amber-400/10 text-amber-200",
  done: "border-emerald-400/50 bg-emerald-400/10 text-emerald-200",
  dropped: "border-border bg-surface-raised text-muted",
};

export function TicketStatusBadge({ status }: { status: TicketStatus }) {
  return <span className={`rounded-full border px-2 py-0.5 text-xs font-semibold ${CLASSES[status]}`}>{t.ticketStatus[status]}</span>;
}
