/** What a manager can change about how the restaurant works. */
export interface Settings {
  /** Hundredths of a percent: 500 is 5%. Half is CGST and half is SGST. */
  gst: number;
  /** Minutes until a ticket turns to warning, then to late. */
  warningMinutes: number;
  lateMinutes: number;
}

/** What a new restaurant starts with. Orders with no rate of their own are from when 5% was the only one. */
export const defaultSettings: Settings = { gst: 500, warningMinutes: 10, lateMinutes: 20 };

/** 250 is "2.5%". */
export const formatRate = (basisPoints: number) => `${basisPoints / 100}%`;
