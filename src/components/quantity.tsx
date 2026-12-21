import { Icon } from "./icon";

export function Quantity({
  value,
  label,
  onChange,
  min = 1,
  max = 99,
}: {
  value: number;
  /** What is being counted, for screen readers. */
  label: string;
  onChange: (value: number) => void;
  min?: number;
  max?: number;
}) {
  const step = "grid size-11 place-items-center enabled:hover:bg-steel-light disabled:text-perforation";
  return (
    <div role="group" aria-label={label} className="inline-flex items-center rounded-control border-2 border-ink bg-paper">
      <button type="button" aria-label="One less" disabled={value <= min} onClick={() => onChange(value - 1)} className={step}>
        <Icon name="minus" />
      </button>
      <output className="w-9 text-center text-2xl font-bold">{value}</output>
      <button type="button" aria-label="One more" disabled={value >= max} onClick={() => onChange(value + 1)} className={step}>
        <Icon name="plus" />
      </button>
    </div>
  );
}
