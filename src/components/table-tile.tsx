import type { TableState } from "@/domain/status";
import { Icon, type IconName } from "./icon";

export type TileState = TableState | "late";

const looks: Record<TileState, [string, IconName | null, string]> = {
  free: ["Free", null, "border-2 border-dashed border-line"],
  reserved: ["Reserved", "clock", "border-2 border-line bg-steel-light"],
  ordering: ["Ordering", "pencil", "bg-ink text-paper shadow-table"],
  waiting: ["Waiting", "flame", "bg-paper shadow-table"],
  eating: ["Eating", "plate", "bg-paper shadow-table"],
  bill: ["Needs bill", "receipt", "bg-turmeric shadow-table"],
  late: ["Late", "alert", "bg-tomato text-paper shadow-table"],
};

export function TableTile({
  number,
  state,
  detail,
  shape,
  onSelect,
}: {
  number: number;
  state: TileState;
  detail: string;
  shape: "round" | "square" | "long";
  onSelect: () => void;
}) {
  const [label, icon, look] = looks[state];
  return (
    <button
      type="button"
      onClick={onSelect}
      className={`flex h-[6.375rem] w-full flex-col items-center justify-center gap-px transition-colors ${look} ${shape === "round" ? "rounded-[50%]" : "rounded-table"}`}
    >
      <span className="text-[2.125rem] leading-[0.95] font-bold">
        <span className="sr-only">Table </span>
        {number}
      </span>
      <span className="flex items-center gap-1 text-[1.0625rem] leading-tight font-bold">
        {icon && <Icon name={icon} className="size-[0.95em]" />}
        {label}
      </span>
      <span className="text-base leading-tight">{detail}</span>
    </button>
  );
}
