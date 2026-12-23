const moneyFormat = new Intl.NumberFormat("en-PK", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
// Intl formats decimal strings exactly; values are never converted to floating point here.
export const money = (v: string | number | null | undefined) => (v == null ? "—" : moneyFormat.format(v as number));
export const trim = (v: string | number | null | undefined) => String(v ?? "").replace(/(\.\d*?)0+$/, "$1").replace(/\.$/, "");
export const day = (v: string | null | undefined) => (v ? v.slice(0, 10) : "—");
export const monthName = (v: string) => new Date(v).toLocaleDateString("en-GB", { month: "long", year: "numeric", timeZone: "UTC" });
export const today = () => new Date().toLocaleDateString("en-CA");
export const fullName = (e: { firstName: string; lastName?: string | null }) => [e.firstName, e.lastName].filter(Boolean).join(" ");
/** Adds 2-decimal money strings exactly, in whole paisa. */
export function sumCents(values: string[]) {
  const total = values.reduce((sum, v) => {
    const [whole, fraction = ""] = v.split(".");
    return sum + BigInt(whole!) * 100n + BigInt(fraction.padEnd(2, "0").slice(0, 2));
  }, 0n);
  return `${total / 100n}.${String(total % 100n).padStart(2, "0")}`;
}
