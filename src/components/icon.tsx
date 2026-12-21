const paths = {
  alert: "M12 4 2.8 20h18.4L12 4Zm0 6v5m0 2.5v.5",
  back: "M10 5l-7 7 7 7M3.500 12H21",
  bell: "M6 17V11a6 6 0 0 1 12 0v6l2 2H4l2-2Zm4 4h4M12 3v2",
  check: "m4 12.5 5.5 5.5L20 6.5",
  clock: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Zm0-14v5.5l3.5 2",
  close: "M5 5l14 14M19 5 5 19",
  flame: "M12 21c4 0 6.5-2.6 6.5-6.2 0-4.3-3.8-6-4.5-11.3C10.500 5.500 10 9 10 10.500 9 10 8.500 9 8.500 8 6.500 9.800 5.500 12 5.500 14.800 5.500 18.400 8 21 12 21Z",
  join: "M9.500 14.500l5-5M11 6.500l1.500-1.500a4.600 4.600 0 0 1 6.500 6.500L17.500 13M13 17.500 11.500 19A4.600 4.600 0 0 1 5 12.500L6.500 11",
  minus: "M5 12h14",
  move: "M4 8h15l-4-4M20 16H5l4 4",
  pencil: "M4 20l1-4.500L16.500 4 20 7.500 8.500 19 4 20Z",
  plate: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Zm0-4.500a4.500 4.500 0 1 0 0-9 4.500 4.500 0 0 0 0 9Z",
  plus: "M12 5v14M5 12h14",
  receipt: "M6 3h12v18l-3-2-3 2-3-2-3 2V3Zm3 5h6M9 12h6",
  search: "M10.500 18a7.500 7.500 0 1 0 0-15 7.500 7.500 0 0 0 0 15Zm5.500-2 5 5",
  undo: "M9 6 4 11l5 5M4 11h10a5 5 0 0 1 0 10h-3",
} as const;

export type IconName = keyof typeof paths;

/** Decorative: always place it beside text, or label the control it sits in. */
export function Icon({ name, className = "" }: { name: IconName; className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      aria-hidden="true"
      className={`size-[1.1em] shrink-0 fill-none stroke-current ${className}`}
      strokeWidth={2.4}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d={paths[name]} />
    </svg>
  );
}
