// One session, read turn by turn: moving over the hill says what was typed, how large the context was and what it cost.
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type PointerEvent } from "react";
import { getJson } from "../api.ts";
import { useDash } from "../dash.ts";
import { mainLevel } from "../model.ts";
import { tip as flagTip, useCostFlags } from "../ui.tsx";
import { clock, useLook, useResize } from "./context.ts";
import { clamp, ease, play, projectColor } from "./draw.ts";
import { drawSession, geometry, type Geo } from "./session-picture.ts";
import type { Detail } from "./world.ts";

export function Session({ back }: { back: () => void }) {
  const { W, P, f, L, place, go } = useLook(), { t } = useDash(), M = W.M, i = M.sessions.findIndex((s) => s.id === place.id), s = M.sessions[i];
  const [D, setD] = useState<Detail | null | undefined>(undefined);
  const cv = useRef<HTMLCanvasElement>(null), host = useRef<HTMLDivElement>(null), geo = useRef<Geo | null>(null), grown = useRef(0), stop = useRef(() => {});
  const [at, setAt] = useState(-1), now = useRef(at); now.current = at;
  const color = projectColor(P, M, s.p), flags = useCostFlags(W.facts.filter((x) => x.s === i));

  useEffect(() => { let on = true; setD(undefined); getJson<Detail | null>(`/api/session?id=${s.id}`).then((r) => { if (on) setD(r?.reqs.length ? r : null); }, () => { if (on) setD(null); }); return () => { on = false; }; }, [W, s.id]);
  const measure = useCallback(() => { const r = host.current!.getBoundingClientRect(); geo.current = D && r.width > 80 ? geometry(D, r.width, r.height) : null; }, [D]);
  const draw = useCallback(() => { if (geo.current && cv.current && now.current >= 0) drawSession(cv.current, geo.current, Math.min(now.current, geo.current.q.length - 1), grown.current, color, P, f, L); }, [color, P, f, L]);
  const drawNow = useRef(draw); drawNow.current = draw;
  // It opens on the turn that cost most.
  useLayoutEffect(() => {
    if (!D) return;
    measure();
    const T = geo.current?.turns ?? [];
    const start = place.at >= 0 ? Math.min(place.at, D.reqs.length - 1) : T[T.reduce((b, o, k) => (o.f >= 0 && o.c > (T[b]?.c ?? -1) ? k : b), 0)]?.f ?? 0;
    setAt(start); now.current = start; grown.current = 0;
    stop.current = play(900, (x) => { grown.current = ease(x); drawNow.current(); }, 80);
    return () => stop.current();
  }, [D]);
  useLayoutEffect(draw, [draw, at]);
  useResize(host, () => { measure(); drawNow.current(); });

  const scrub = (e: PointerEvent) => { const o = geo.current; if (!o || grown.current < 1) return; const x = e.clientX - cv.current!.getBoundingClientRect().left; let b = 0, bd = Infinity; o.xs.forEach((u, k) => { const d = Math.abs(o.X(u) - x); if (d < bd) { bd = d; b = k; } }); setAt(b); };
  const turnBy = (d: number) => { const o = geo.current; if (!o || at < 0) return; setAt(o.turns[clamp(o.q[at].turn + d, 0, o.turns.length - 1)].f); };
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if (e.metaKey || e.ctrlKey || document.querySelector("dialog[open]")) return; if (e.key === "Escape") back(); else if (e.key === "ArrowLeft" || e.key === "ArrowRight") { e.preventDefault(); turnBy(e.key === "ArrowLeft" ? -1 : 1); } };
    addEventListener("keydown", key);
    return () => removeEventListener("keydown", key);
  });

  const G = geo.current, q = D && G && at >= 0 ? G.q[Math.min(at, G.q.length - 1)] : null, wide = D ? D.reqs.at(-1)![0] : 0;
  const day = (k: string) => { const x = new Date(k + "T00:00:00Z"), w = new Intl.DateTimeFormat(f.locale, { weekday: "short", timeZone: "UTC" }).format(x); return `${w[0].toUpperCase()}${w.slice(1)} ${f.dshort(k)}`; };
  // A long session tells the date of a moment too.
  const moment = (m: number) => { const abs = (D?.start ?? 0) + m; return wide > 1440 && D ? `${f.dshort(new Date(Date.parse(s.day + "T00:00:00Z") + Math.floor(abs / 1440) * 864e5).toISOString().slice(0, 10))} ${clock(abs)}` : clock(abs); };
  const figs: [string, string][] = [[f.usd(W.sessionCost[i]), L.cost], [f.dur(W.work[i]), L.work], [f.int(s.owner), L.ownTurns], ...(s.subs.length ? [[f.int(s.subs.length), L.subs] as [string, string]] : []), ...(s.la + s.lr ? [[f.int(s.la + s.lr), L.lines] as [string, string]] : [])];
  return <section className="session">
    <div className="shead">
      <div>
        <button className="back" onClick={back}><svg viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7" /></svg>{place.day ? day(place.day) : L.timeline}</button>
        <h1>{s.title || L.untitled}</h1>
        <p className="facts"><span><i style={{ background: color }} /><b>{M.projects[s.p]}</b></span><span>{M.models[s.parent] ?? L.unknown} {s.runs.length ? M.efforts[mainLevel(s.runs)] : ""}{s.runs.length > 1 ? ` +${s.runs.length - 1}` : ""}</span><span>{day(s.day)}, {clock(s.hour * 60 + s.min)}</span><span>{f.cmp(s.out)} {L.output}</span></p>
      </div>
      <div className="figs">{figs.map(([a, b], k) => <div key={b}><b>{a}{!k && flags.length ? <sup className="flag" tabIndex={0} data-tip={flagTip(t("costNotes"), flags)}>*</sup> : null}</b><span>{b}</span></div>)}</div>
    </div>
    <div className="stage scrub" ref={host}>
      {D === null ? <p className="none">{L.noDetail}</p> : null}
      <canvas ref={cv} hidden={!D} tabIndex={0} role="slider" aria-label={L.course} aria-valuenow={q ? q.turn + 1 : 0} aria-valuetext={q ? `${L.turn(q.turn + 1)}, ${D!.says[q.turn]}` : ""} onPointerMove={scrub} onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); scrub(e); }} onPointerUp={() => { if (at >= 0) go({ at }, { replace: true }); }} />
    </div>
    <div className="say">{q ? <>
      <div className="meta"><span><b>{L.turn(q.turn + 1)}</b></span><span>{moment(q.t)}</span><span>{L.context} <b>{f.cmp(q.ctx)}</b></span><span>{L.thisTurn} <b>{f.usd(G!.turns[q.turn].c)}</b></span><span>{L.spent} <b>{f.usd(G!.spent[Math.min(at, G!.q.length - 1)])}</b></span></div>
      <p>{D!.says[q.turn] || L.noText}</p></> : null}</div>
  </section>;
}
