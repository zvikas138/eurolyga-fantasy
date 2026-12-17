const dtf = new Intl.DateTimeFormat("lt-LT", { weekday: "short", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" });
const tf = new Intl.DateTimeFormat("lt-LT", { hour: "2-digit", minute: "2-digit" });
const df = new Intl.DateTimeFormat("lt-LT", { weekday: "long", month: "long", day: "numeric" });

export const fmtDateTime = (iso?: string | null) => (iso ? dtf.format(new Date(iso)) : "—");
export const fmtTime = (iso?: string | null) => (iso ? tf.format(new Date(iso)) : "—");
export const fmtDay = (iso?: string | null) => (iso ? df.format(new Date(iso)) : "—");

/** "prieš 3 val." / "prieš 2 d." */
export function ago(iso?: string | null): string {
  if (!iso) return "nežinoma";
  const min = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  if (min < 1) return "ką tik";
  if (min < 60) return `prieš ${min} min.`;
  const h = Math.round(min / 60);
  if (h < 48) return `prieš ${h} val.`;
  return `prieš ${Math.round(h / 24)} d.`;
}

/** Laikas iki termino: "1 d. 4 val." / "35 min." / "praėjo" */
export function countdown(iso?: string | null, now = Date.now()): string {
  if (!iso) return "—";
  let s = Math.floor((new Date(iso).getTime() - now) / 1000);
  if (s <= 0) return "prasidėjo";
  const d = Math.floor(s / 86400); s -= d * 86400;
  const h = Math.floor(s / 3600); s -= h * 3600;
  const m = Math.floor(s / 60);
  if (d > 0) return `${d} d. ${h} val.`;
  if (h > 0) return `${h} val. ${m} min.`;
  return `${m} min.`;
}

/** "WRIGHT, MOSES" -> "M. Wright" */
export function shortName(name: string): string {
  if (!name.includes(",")) return name;
  const [last, first] = name.split(",").map((s) => s.trim());
  const cap = (s: string) => s.toLowerCase().replace(/(^|[\s-])\p{L}/gu, (c) => c.toUpperCase());
  return `${first ? first[0].toUpperCase() + ". " : ""}${cap(last)}`;
}
export function fullName(name: string): string {
  if (!name.includes(",")) return name;
  const [last, first] = name.split(",").map((s) => s.trim());
  const cap = (s: string) => s.toLowerCase().replace(/(^|[\s-])\p{L}/gu, (c) => c.toUpperCase());
  return `${cap(first ?? "")} ${cap(last)}`.trim();
}

export const POS_LT: Record<string, string> = { G: "Gynėjas", F: "Puolėjas", C: "Centras", HC: "Treneris" };
export const INJ_LT: Record<string, string> = { out: "Nežais", doubtful: "Abejotinas", probable: "Tikėtinai žais", healthy: "Sveikas" };
export const num = (v: number | null | undefined, d = 1) => (v == null ? "—" : v.toFixed(d));
