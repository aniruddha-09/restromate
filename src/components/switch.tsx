export function Switch({
  checked,
  label,
  onChange,
}: {
  checked: boolean;
  label: string;
  onChange: (checked: boolean) => void;
}) {
  return (
    <button type="button" role="switch" aria-checked={checked} aria-label={label} onClick={() => onChange(!checked)} className="grid h-11 w-14 shrink-0 place-items-center">
      <span className={`flex h-7 w-13 items-center rounded-full border-2 px-0.5 transition-colors ${checked ? "border-tomato bg-tomato" : "border-line bg-paper"}`}>
        <span className={`size-5 rounded-full transition-transform ${checked ? "translate-x-6 bg-paper" : "bg-line"}`} />
      </span>
    </button>
  );
}
