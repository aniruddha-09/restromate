import type { ComponentProps } from "react";

const looks = {
  primary: "border-ink bg-ink text-paper enabled:hover:bg-ink-soft",
  outline: "border-ink bg-paper text-ink enabled:hover:bg-steel-light",
  danger: "border-tomato bg-tomato text-paper enabled:hover:bg-tomato-deep",
  onDark: "border-paper bg-transparent text-paper enabled:hover:bg-ink-soft",
};
const sizes = {
  normal: "min-h-11 px-4 text-xl",
  large: "min-h-14 px-5 text-2xl",
};

export function Button({
  look = "outline",
  size = "normal",
  className = "",
  type = "button",
  ...props
}: ComponentProps<"button"> & { look?: keyof typeof looks; size?: keyof typeof sizes }) {
  return (
    <button
      type={type}
      className={`inline-flex items-center justify-center gap-2 rounded-control border-2 font-bold transition-colors enabled:active:translate-y-px disabled:border-line disabled:bg-steel-light disabled:text-ink-soft ${looks[look]} ${sizes[size]} ${className}`}
      {...props}
    />
  );
}
