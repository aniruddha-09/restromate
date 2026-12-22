/** Restaurant rules that a manager might want to change. */
export const config = {
  restaurantName: "Restromate",
  timing: { warningMinutes: 10, lateMinutes: 20 },
  /** Basis points: 250 is 2.5%. */
  tax: { cgst: 250, sgst: 250 },
} as const;
