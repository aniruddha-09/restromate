import type { Paise } from "./types";

const whole = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  maximumFractionDigits: 0,
});
const exact = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR" });

/** Shows paise only when there are some: ₹240, ₹249.50. */
export function formatMoney(amount: Paise): string {
  return (amount % 100 === 0 ? whole : exact).format(amount / 100);
}

/**
 * Reads what someone typed, such as "1,732.5", as whole paise. Null if it is not
 * an amount. Works on the digits, so no decimal rounding can creep in.
 */
export function parseMoney(text: string): Paise | null {
  const match = /^(\d{1,8})(?:\.(\d{0,2}))?$/.exec(text.replaceAll(",", "").trim());
  if (!match) return null;
  return Number(match[1]) * 100 + Number((match[2] ?? "").padEnd(2, "0"));
}

export function percentOf(amount: Paise, basisPoints: number): Paise {
  return Math.round((amount * basisPoints) / 10_000);
}

/**
 * Shares `total` in proportion to `weights`. Leftover paise go to the largest
 * remainders (earliest first on a tie), so the parts always add up to `total`.
 */
export function allocate(total: Paise, weights: readonly number[]): Paise[] {
  if (weights.length === 0) throw new RangeError("At least one share is needed");
  if (!Number.isSafeInteger(total) || total < 0) throw new RangeError("Total must be whole paise");
  if (weights.some((w) => !Number.isSafeInteger(w) || w < 0)) {
    throw new RangeError("Weights must be whole numbers of zero or more");
  }
  const sum = weights.reduce((a, b) => a + b, 0);
  if (sum === 0) throw new RangeError("At least one weight must be above zero");

  const parts = weights.map((w, index) => {
    const product = BigInt(total) * BigInt(w);
    return { index, share: Number(product / BigInt(sum)), rest: Number(product % BigInt(sum)) };
  });
  const leftover = total - parts.reduce((a, p) => a + p.share, 0);
  [...parts]
    .sort((a, b) => b.rest - a.rest || a.index - b.index)
    .slice(0, leftover)
    .forEach((p) => (p.share += 1));
  return parts.map((p) => p.share);
}
