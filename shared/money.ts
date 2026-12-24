// All money is an integer number of minor units (paisa, cents). Every supported currency has 2 decimals.
export const CURRENCIES: Record<string, string> = {
  PKR: "Rs", USD: "$", EUR: "€", GBP: "£", AED: "AED", SAR: "SAR", INR: "₹", CAD: "CA$", AUD: "A$",
};

export function formatMoney(minor: number, currency: string): string {
  const abs = Math.abs(minor);
  const whole = Math.floor(abs / 100).toLocaleString("en-US");
  const cents = abs % 100;
  const symbol = CURRENCIES[currency] ?? currency;
  const gap = /[A-Za-z]$/.test(symbol) ? "\u00a0" : "";
  return `${minor < 0 ? "−" : ""}${symbol}${gap}${whole}${cents ? "." + String(cents).padStart(2, "0") : ""}`;
}

/** "1,250.5" -> 125050. Works on the digits, so no floating point is involved. Null when it is not a valid amount. */
export function parseMoney(input: string): number | null {
  const match = /^(\d{1,9})(?:\.(\d{1,2}))?$/.exec(input.replace(/[,\s]/g, ""));
  if (!match) return null;
  return Number(match[1]) * 100 + Number((match[2] ?? "").padEnd(2, "0"));
}

/** Plain decimal text for inputs and CSV files. */
export function minorToDecimal(minor: number): string {
  const abs = Math.abs(minor);
  const cents = abs % 100;
  return `${minor < 0 ? "-" : ""}${Math.floor(abs / 100)}${cents ? "." + String(cents).padStart(2, "0") : ""}`;
}

export type OrderTotals = { subtotal: number; total: number };

export function orderTotals(items: { quantity: number; unitPrice: number }[], discount: number, charges: number): OrderTotals {
  const subtotal = items.reduce((sum, i) => sum + i.quantity * i.unitPrice, 0);
  return { subtotal, total: subtotal - discount + charges };
}
