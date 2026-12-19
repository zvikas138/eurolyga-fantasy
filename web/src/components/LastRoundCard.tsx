import type { AppData } from "../data";
import { lastRound } from "../lib/lastRound";
import { shortName } from "../lib/fmt";
import { actions, useUser } from "../store";
import { Card } from "./ui";

const ROLE_LT: Record<string, string> = { captain: "Kapitonas ×2", starter: "Penketas", sixth: "6-as", bench: "Suolas ×0.5", coach: "Treneris" };

export function LastRoundCard({ data, openPlayer, compact = false }: { data: AppData; openPlayer?: (id: string) => void; compact?: boolean }) {
  const user = useUser();
  const lr = lastRound(data, user);
  if (!lr) return null;
  const head = lr.total ?? null;
  const title = <>{lr.round} turas – mano komanda {lr.live && <span className="badge dbl">vyksta</span>}</>;
  if (compact) {
    return (
      <div className="note">
        {lr.round} turas{lr.live ? " (dar vyksta)" : ""}: jūsų komanda surinko{" "}
        <b>{head != null ? head.toFixed(1) : `${lr.raw.toFixed(1)} (be koeficientų)`}</b> tšk.
        {lr.rec && <> Prognozė buvo {lr.rec.projected.toFixed(1)}.</>} Daugiau – „Komanda“.
      </div>
    );
  }
  const players = lr.rows.filter((r) => r.role !== "coach").map((r) => data.byId.get(r.id)).filter(Boolean);
  return (
    <Card title={title} right={<span className="total">{head != null ? head.toFixed(1) : lr.raw.toFixed(1)} tšk.</span>}>
      {lr.rec ? (
        <div className="muted small">
          Su prieš terminą rekomenduotu penketu ir kapitonu. Prognozė buvo {lr.rec.projected.toFixed(1)} tšk.
          {" "}Geriausias įmanomas iš šios sudėties: {lr.best.toFixed(1)}
          {lr.bestCaptain && ` (kapitonas ${shortName(data.byId.get(lr.bestCaptain)?.name ?? "")})`}.
        </div>
      ) : (
        <div className="muted small">
          Penketas prieš terminą nebuvo išsaugotas (programėlė jį įsimena, kai atidarote ją iki termino), todėl rodoma
          visų žaidėjų taškų suma be koeficientų. Su geriausiu penketu ir kapitonu būtų {lr.best.toFixed(1)} tšk.
        </div>
      )}
      <table className="tbl">
        <tbody>
          {lr.rows.map((r) => {
            const p = data.byId.get(r.id);
            return (
              <tr key={r.id} onClick={() => openPlayer?.(r.id)}>
                <td>{shortName(p?.name ?? r.id)} <span className="muted small">{p?.team}</span></td>
                <td className="muted small">{r.role ? ROLE_LT[r.role] : ""}</td>
                <td>{r.played || r.role === "coach" ? <b>{(r.pts * (lr.rec ? r.mult : 1)).toFixed(1)}</b> : <span className="muted">—</span>}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
      {lr.rec && (
        <label className="lbl small">Žaidime pasirinkote kitą kapitoną?
          <select className="input small" style={{ minWidth: 170 }} value={lr.rec.captain ?? ""}
            onChange={(e) => actions.setRecordCaptain(lr.round, e.target.value)}>
            {players.map((p) => <option key={p!.id} value={p!.id}>{shortName(p!.name)}</option>)}
          </select>
        </label>
      )}
      {lr.live && <div className="muted small">Turas dar vyksta – „—“ reiškia, kad žaidėjas dar nežaidė.</div>}
    </Card>
  );
}
