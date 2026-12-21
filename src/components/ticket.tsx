import type { OrderStatus } from "@/domain/status";
import type { Urgency } from "@/domain/timing";
import { Icon, type IconName } from "./icon";

type Tone = "late" | "warning" | "new" | "plain";

const tones: Record<Tone, string> = {
  late: "bg-tomato text-paper",
  warning: "bg-turmeric",
  new: "bg-ink text-paper",
  plain: "bg-paper",
};

const labels: Record<OrderStatus, [string, IconName]> = {
  draft: ["Not sent", "pencil"],
  new: ["New", "bell"],
  cooking: ["Cooking", "flame"],
  ready: ["Ready", "check"],
  served: ["Served", "plate"],
  paid: ["Paid", "receipt"],
  cancelled: ["Cancelled", "close"],
};

function header(status: OrderStatus, urgency: Urgency | null): [Tone, string, IconName] {
  if (urgency === "late") return ["late", "Late", "alert"];
  if (urgency === "warning") return ["warning", "Hurry", "clock"];
  const [label, icon] = labels[status];
  return [status === "new" ? "new" : "plain", label, icon];
}

const sizes = {
  compact: { head: "pt-3", title: "text-[2.125rem]", detail: "leading-tight" },
  large: { head: "pt-7 text-[1.625rem]", title: "text-[3.75rem]", detail: "text-2xl" },
};
type TicketSize = keyof typeof sizes;

interface HeadProps {
  title: string;
  detail: string;
  status: OrderStatus;
  /** Null when nothing is outstanding. */
  minutes: number | null;
  urgency: Urgency | null;
}

/** The paper and its header. "large" is for the kitchen, "compact" for the board. */
export function TicketFrame({
  title,
  detail,
  status,
  minutes,
  urgency,
  size,
  children,
}: HeadProps & { size: TicketSize; children: React.ReactNode }) {
  const [tone, label, icon] = header(status, urgency);
  return (
    <article className="flex flex-col bg-paper shadow-ticket">
      <header className={`border-b-2 border-ink px-4 pb-2.5 ${tones[tone]} ${sizes[size].head}`}>
        <div className="flex items-center justify-between gap-2 leading-tight font-semibold">
          <span className="flex items-center gap-1.5">
            <Icon name={icon} />
            {label}
          </span>
          {minutes !== null && <span>{minutes === 0 ? "Just now" : `${minutes} min`}</span>}
        </div>
        <h3 className={`mt-1 leading-none font-bold [overflow-wrap:anywhere] ${sizes[size].title}`}>{title}</h3>
        <p className={`mt-1 ${sizes[size].detail}`}>{detail}</p>
      </header>
      {children}
    </article>
  );
}
