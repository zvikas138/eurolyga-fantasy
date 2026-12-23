import { useEffect, useState } from "react";
import type { Advanced, FormState } from "../types";

const base = import.meta.env.BASE_URL;
let cache: Advanced | null = null;

/** Išplėstinė statistika kraunama tik atidarius „Statistika“ (failas didesnis). */
export function useAdvanced(): { adv: Advanced | null; err: string | null } {
  const [adv, setAdv] = useState<Advanced | null>(cache);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    let stop = false;
    fetch(`${base}data/advanced.json`, { cache: "no-cache" })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`HTTP ${r.status}`))))
      .then((d: Advanced) => { cache = d; if (!stop) setAdv(d); })
      .catch((e) => { if (!stop && !cache) setErr(String(e?.message ?? e)); });
    return () => { stop = true; };
  }, []);
  return { adv, err };
}

/** Vienų rungtynių įvertinimas pagal žaidėjo vidurkį, perskaičiuotą sužaistoms minutėms (kaip pipeline). */
export function gameVerdict(pir: number, min: number, avgPir: number | null | undefined, avgMin: number | null | undefined,
                            sd = 6): FormState {
  if (avgPir == null || !avgMin) return "steady";
  const exp = min ? avgPir * Math.min(1.3, min / avgMin) : 0;
  const d = pir - exp;
  const t = Math.max(6, 0.9 * sd);
  return d >= t ? "hot" : d <= -t ? "cold" : "steady";
}

export const FORM_ICON: Record<FormState, string> = { hot: "🔥", cold: "🧊", steady: "" };
export const FORM_LT: Record<FormState, string> = { hot: "Užsidegęs", cold: "Atšalęs", steady: "Stabilus" };
