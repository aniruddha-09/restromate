/** The square mark used on Indian menus: a dot for veg, a triangle for non-veg. */
export function VegMark({ veg }: { veg: boolean }) {
  return (
    <svg viewBox="0 0 16 16" role="img" aria-label={veg ? "Veg" : "Non-veg"} className={`size-4 shrink-0 ${veg ? "text-leaf" : "text-tomato"}`}>
      <rect x="1" y="1" width="14" height="14" fill="#fff" stroke="currentColor" strokeWidth="2" />
      {veg ? <circle cx="8" cy="8" r="3.5" fill="currentColor" /> : <path d="M8 4 12 11.500H4Z" fill="currentColor" />}
    </svg>
  );
}
