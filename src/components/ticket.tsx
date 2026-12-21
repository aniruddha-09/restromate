import type { OrderStatus } from "@/domain/status";
import type { Urgency } from "@/domain/timing";
import type { OrderItem } from "@/domain/types";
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
  normal: { head: "pt-6", title: "text-[2.875rem]", detail: "" },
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
  size = "normal",
  children,
}: HeadProps & { size?: TicketSize; children: React.ReactNode }) {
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

export function Ticket({
  items,
  children,
  ...head
}: HeadProps & {
  items: OrderItem[];
  /** Actions at the foot of the ticket. */
  children?: React.ReactNode;
}) {
  return (
    <TicketFrame {...head}>
      <ul className="px-4 pt-1.5">
        {items.map((item) => (
          <TicketLine key={item.id} item={item} />
        ))}
      </ul>
      <div className="flex flex-col gap-2 p-4">{children}</div>
    </TicketFrame>
  );
}

function TicketLine({ item }: { item: OrderItem }) {
  const cancelled = item.status === "cancelled";
  return (
    <li className="grid grid-cols-[1.75rem_minmax(0,1fr)] border-b border-dashed border-perforation py-2 text-[1.5625rem] leading-[1.08] font-semibold">
      <span className="text-tomato">{item.quantity}</span>
      <span>
        <span className={cancelled ? "line-through" : ""}>{item.name}</span>
        {cancelled && <span className="block text-xl">Cancelled</span>}
        {item.note && <span className="mt-0.5 block text-[1.3125rem] font-bold text-tomato">{item.note}</span>}
      </span>
    </li>
  );
}
