export const eur = (cents: number): string => (cents / 100).toLocaleString("pt-PT", { style: "currency", currency: "EUR" });
export const dmy = (iso: string): string => iso.split("-").reverse().join("/");
const MONTHS = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
export const monthLabel = (iso: string): string => `${MONTHS[Number(iso.slice(5, 7)) - 1]} ${iso.slice(2, 4)}`;
export const pct = (v: number | null): string => (v === null ? "—" : `${v.toLocaleString("pt-PT", { maximumFractionDigits: 3 })} %`);
