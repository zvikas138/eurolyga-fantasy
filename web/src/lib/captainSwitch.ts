import type { AppData } from "../data";
import type { MyRoundRecord } from "../types";
import { actualPts } from "./history";

/** Standartinio normaliojo skirstinio pasiskirstymo funkcija. */
export function phi(x: number): number {
  // Abramowitz–Stegun 7.1.26
  const t = 1 / (1 + 0.3275911 * Math.abs(x) / Math.SQRT2);
  const y = 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t
    * Math.exp(-(x * x) / 2);
  return x >= 0 ? (1 + y) / 2 : (1 - y) / 2;
}

export interface SwitchOption {
  id: string; proj: number; std: number; utc: string | null; opp: string | null;
  need: number;      // kiek reikia surinkti, kad apsimokėtų
  prob: number;      // tikimybė surinkti daugiau
  ev: number;        // vidutinis pokytis, jei perkeliama (taškais)
}
export interface CaptainAdvice {
  round: number; captain: string; capPlayed: boolean; capPts: number;
  options: SwitchOption[]; best: SwitchOption | null;
}

/** Ar žaidėjo rungtynės šiame ture jau sužaistos / prasidėjo (tada jam kapitono priskirti nebegalima). */
function started(data: AppData, id: string, round: number, now: number): boolean {
  const p = data.byId.get(id);
  if (!p) return true;
  if (p.log.some((g) => g.r === round)) return true;
  return !p.live || p.live.round !== round || !p.live.utc || new Date(p.live.utc).getTime() <= now;
}

/**
 * Vykstant turui: ar verta perkelti kapitoną dar nežaidusiam penketo žaidėjui.
 * Perkėlus, kapitono dvigubinimas atitenka naujam: pokytis = jo taškai − dabartinio kapitono taškai.
 */
export function captainAdvice(data: AppData, rec: MyRoundRecord | null, round: number, now = Date.now(),
                              minGain = 1): CaptainAdvice | null {
  if (!rec?.captain) return null;
  const cap = data.byId.get(rec.captain);
  if (!cap) return null;
  const capPlayed = started(data, cap.id, round, now) && cap.log.some((g) => g.r === round);
  const capStarted = started(data, cap.id, round, now);
  if (capStarted && !capPlayed) return null;    // rungtynės vyksta – rezultato dar nėra
  const capPts = capPlayed ? (actualPts(data, cap.id, round) ?? 0) : (cap.live?.proj ?? 0);
  const capSd = capPlayed ? 0 : (cap.live?.std ?? 6);
  const options: SwitchOption[] = [];
  for (const id of rec.starters) {
    if (id === rec.captain || started(data, id, round, now)) continue;
    const p = data.byId.get(id)!;
    const sd = Math.max(p.live!.std, 3);
    const s = Math.sqrt(sd * sd + capSd * capSd);
    options.push({ id, proj: p.live!.proj, std: sd, utc: p.live!.utc, opp: p.live!.opp, need: capPts,
                   prob: 1 - phi((capPts - p.live!.proj) / s), ev: Math.round((p.live!.proj - capPts) * 10) / 10 });
  }
  options.sort((a, b) => b.ev - a.ev);
  const best = options.length && options[0].ev >= minGain ? options[0] : null;
  return { round, captain: cap.id, capPlayed, capPts, options, best };
}
