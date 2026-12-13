/* How dates and quantities read in reasons, options and emails. */
const WD = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MO = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** "2026-12-29" → "Tue 29 Dec" */
export const dayName = (date: string) => {
  const d = new Date(`${date}T00:00:00Z`);
  return `${WD[d.getUTCDay()]} ${d.getUTCDate()} ${MO[d.getUTCMonth()]}`;
};
export const num = (n: number) => n.toLocaleString("en-US");
export const usd = (n: number) => `$${Math.round(n).toLocaleString("en-US")}`;
