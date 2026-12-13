/** Locale-independent date formatting so server and client always agree. */
const formatter = new Intl.DateTimeFormat("en-GB", {
  day: "2-digit",
  month: "short",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
});

export function formatDateTime(value: Date | string): string {
  const date = typeof value === "string" ? new Date(value) : value;
  return formatter.format(date);
}

/** Indian-rupee presentation from integer paise. */
export function formatMoney(cents: number): string {
  return `₹${(cents / 100).toLocaleString("en-IN", {
    maximumFractionDigits: 0,
  })}`;
}
