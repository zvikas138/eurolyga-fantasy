/** Komandos draugų traumų įtaka. Ta pati logika kaip pipeline/elf/model.py: absence_boosts. */
export interface TeamPlayer { id: string; pos: string; base: number; rot: number; absent: number }

export function absenceBoosts(tp: TeamPlayer[], alpha: number, samePosW: number): Map<string, [string, number][]> {
  const out = new Map<string, [string, number][]>();
  for (const miss of tp) {
    const lost = Math.max(0, miss.base) * miss.rot * miss.absent * alpha;
    if (lost <= 0.01) continue;
    const recv = tp.filter((t) => t.id !== miss.id && t.absent < 1 && t.rot > 0);
    const w = recv.map((t) => Math.max(0, t.base) * t.rot * (1 - t.absent) * (t.pos === miss.pos ? samePosW : 1));
    const tot = w.reduce((a, b) => a + b, 0);
    if (tot <= 0) continue;
    recv.forEach((t, i) => {
      if (w[i] <= 0) return;
      const arr = out.get(t.id) ?? [];
      arr.push([miss.id, (lost * w[i]) / tot]);
      out.set(t.id, arr);
    });
  }
  return out;
}
