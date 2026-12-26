// The first page: the money of the days shown, what it is colored by, and the sessions themselves.
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { getJson } from "../api.ts";
import { useCostFlags, tip as flagTip } from "../ui.tsx";
import { useDash } from "../dash.ts";
import { clock, useLook, useResize } from "./context.ts";
import { clamp, effortColor, modelColor, projectColor } from "./draw.ts";
import { Stage, isSession, type View, type Zone } from "./stage.ts";
import { Rich } from "./Rich.tsx";
import { Strip } from "./Strip.tsx";
import { Tip, TipBody, type TipAt } from "./Tip.tsx";
import { costOf, countOf, fits, keyOf, type By, type DayRows, type Pick } from "./world.ts";

const BYS: By[] = ["project", "model", "effort"];

// The days and the selection an address stands for, as numbers.
export function useWindow() {
  const { W, place } = useLook();
  return useMemo(() => {
    const N = W.N, idx = (d: string, or: number) => W.at.get(d) ?? (d && d < W.days[0] ? 0 : or);
    const from = place.range === "all" ? 0 : place.range ? Math.max(0, N - Number(place.range)) : idx(place.from, 0), to = place.range ? N - 1 : idx(place.to, N - 1);
    const pick: Pick = { project: place.project ? W.M.projects.indexOf(place.project) : -1, model: place.model ? W.M.models.indexOf(place.model) : -1, effort: place.effort ? W.M.efforts.indexOf(place.effort) : -1 };
    return { from: Math.min(from, to), to, day: place.day ? idx(place.day, -1) : -1, pick };
  }, [W, place.range, place.from, place.to, place.day, place.project, place.model, place.effort]);
}

export function Timeline({ open }: { open: (s: number, from: DOMRect, color: string) => void }) {
  const { W, P, f, L, place, go } = useLook(), { t } = useDash(), { from, to, day, pick } = useWindow(), { by, arrange } = place;
  const cv = useRef<HTMLCanvasElement>(null), host = useRef<HTMLDivElement>(null), stage = useRef<Stage | null>(null), first = useRef(true);
  const [tip, setTip] = useState<TipAt>(null);
  const n = to - from + 1, M = W.M;

  const enter = (z: Zone) => (z.from < z.to ? go({ range: "", from: W.days[z.from], to: W.days[z.to] }) : go({ day: W.days[z.from] }));
  const F = useMemo(() => W.facts.filter((x) => (day >= 0 ? x.di === day : x.di >= from && x.di <= to)), [W, from, to, day]);
  const mine = useMemo(() => F.filter((x) => fits(W, pick, x)), [W, F, pick]);
  const color = (b: By, k: number) => (b === "project" ? projectColor(P, M, k) : b === "model" ? modelColor(P, k) : effortColor(P, k));

  const show = (at: Parameters<ConstructorParameters<typeof Stage>[1]["tip"]>[0], x: number, y: number) => {
    if (!at) return setTip(null);
    const st = stage.current!;
    if (isSession(at)) {
      const s = M.sessions[at.s], all = W.sessionCost[at.s], parts = W.stretches.filter((o) => o.s === at.s && (at.day < 0 || o.d === at.day)), a = parts[0], z = parts.at(-1), level = s.runs.length ? M.efforts[[...s.runs].sort((p, q) => q[1] - p[1])[0][0]] : "";
      const when = a && z ? `${st.weekday(a.d)} ${st.dm(a.d)}, ${clock(a.a)} – ${a.d === z.d ? "" : `${st.dm(z.d)}, `}${clock(z.a + z.n)}` : f.startText(s);
      return setTip({ x, y, body: <TipBody title={s.title || L.untitled} lines={[[projectColor(P, M, s.p), `${M.projects[s.p]} · ${M.models[s.parent] ?? L.unknown} ${level}`], [null, when]]} figure={f.usd(at.v)} small={all - at.v > 0.01 ? L.ofAll(f.usd(all)) : `${f.dur(W.work[at.s])} · ${L.turns(f.int(s.owner))}`} /> });
    }
    const Z = W.facts.filter((o) => o.di >= at.from && o.di <= at.to && fits(W, pick, o)), per = new Map<number, number>();
    for (const o of Z) per.set(o.s, (per.get(o.s) ?? 0) + o.c);
    const top = [...per].sort((p, q) => q[1] - p[1])[0];
    setTip({ x, y, body: <TipBody title={at.from === at.to ? `${st.weekday(at.from, true)} ${st.dm(at.from)}` : st.span(at)} lines={top ? [[projectColor(P, M, M.sessions[top[0]].p), `${M.sessions[top[0]].title || L.untitled} ${f.usd(top[1])}`]] : []} figure={f.usd(costOf(Z))} small={L.sessions(f.int(per.size))} /> });
  };
  const hooks = useRef({ enter, open, show }); hooks.current = { enter, open, show };

  const view: View = { from, to, day, arrange, by, pick };
  const dragging = useRef(false);
  const render = (ms: number) => stage.current!.show(W, view, P, f, L, ms);
  useLayoutEffect(() => {
    stage.current ??= new Stage(cv.current!, { open: (...a) => hooks.current.open(...a), enter: (z) => hooks.current.enter(z), tip: (...a) => hooks.current.show(...a) });
    render(first.current ? 1000 : dragging.current ? 260 : 720); first.current = dragging.current = false;
  }, [W, P, f, L, from, to, day, arrange, by, pick]);
  useEffect(() => () => { stage.current?.stop(); stage.current = null; first.current = true; }, []);
  useResize(host, () => render(200));
  // A day's waves are read when it is opened.
  useEffect(() => { if (day < 0) return; let on = true; getJson<DayRows>(`/api/day?day=${W.days[day]}`).then((r) => { if (on) stage.current?.setWaves(r); }, () => {}); return () => { on = false; }; }, [W, day]);

  const page = (k: number) => { if (day >= 0) return go({ day: W.days[clamp(day + k, 0, W.N - 1)] }); const a = clamp(from + k * n, 0, W.N - n); go({ range: "", from: W.days[a], to: W.days[a + n - 1] }); };
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.defaultPrevented || document.querySelector("dialog[open]") || /INPUT|SELECT|TEXTAREA/.test((e.target as Element).tagName)) return;
      if (e.key === "Escape") { if (place.project || place.model || place.effort) go({ project: "", model: "", effort: "" }); else if (day >= 0) go({ day: "" }); }
      else if (day >= 0 && e.target !== cv.current && (e.key === "ArrowLeft" || e.key === "ArrowRight")) page(e.key === "ArrowLeft" ? -1 : 1);
    };
    addEventListener("keydown", key);
    return () => removeEventListener("keydown", key);
  });

  const total = costOf(mine), count = countOf(mine), sums = new Map<number, number>();
  // A chip says what choosing it would leave, so it counts under the other selections only.
  for (const x of F) if (fits(W, { ...pick, [by]: -1 }, x)) { const k = keyOf(W, by, x); sums.set(k, (sums.get(k) ?? 0) + x.c); }
  const [every, setEvery] = useState(false);
  const names = by === "project" ? M.projects : by === "model" ? M.models : M.efforts;
  const keys = [...sums].filter(([k, v]) => v > 0 || k === pick[by]).sort((a, b) => (by === "effort" ? a[0] - b[0] : b[1] - a[1]));
  // Small ones wait behind a button, so the row stays one line for most.
  const whole = keys.reduce((k, [, v]) => k + v, 0), shown = every ? keys : keys.filter(([k, v], i) => by !== "project" || k === pick[by] || (i < 8 && v >= whole * 0.01)), rest = keys.length - shown.length;
  const before = day < 0 && from - n >= 0 ? costOf(W.facts.filter((x) => x.di >= from - n && x.di < from && fits(W, pick, x))) : 0, change = before ? Math.round((total / before - 1) * 100) : null;
  const lines = pick.project >= 0 && pick.model < 0 && pick.effort < 0 ? [...new Set(mine.map((x) => x.s))].reduce((k, s) => k + M.sessions[s].la + M.sessions[s].lr, 0) : 0;
  const flags = useCostFlags(mine), note = flags.length ? <sup className="flag" tabIndex={0} data-tip={flagTip(t("costNotes"), flags)}>*</sup> : null;
  const dayName = (d: number) => { const D = new Date(W.days[d] + "T00:00:00Z"), w = new Intl.DateTimeFormat(f.locale, { weekday: "long", timeZone: "UTC" }).format(D); return `${w[0].toUpperCase()}${w.slice(1)} ${new Intl.DateTimeFormat(f.locale, { day: "numeric", month: "numeric", timeZone: "UTC" }).format(D)}`; };

  return <section className="time">
    <div className="head">
      <div>
        <div className="headline"><h1>{day >= 0 ? dayName(day) : <>{f.usd(Math.round(total))}{note}</>}</h1>
          {day >= 0 || n < W.N ? <div className="arrows">
            <button onClick={() => page(-1)} disabled={day >= 0 ? !day : !from} aria-label={L.earlier}><svg viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7" /></svg></button>
            <button onClick={() => page(1)} disabled={day >= 0 ? day === W.N - 1 : to === W.N - 1} aria-label={L.later}><svg viewBox="0 0 24 24"><path d="M9 5l7 7-7 7" /></svg></button>
          </div> : null}</div>
        <p className="facts">
          {day >= 0 ? <><button className="ln" onClick={() => go({ day: "" })}>{L.back(n)}</button><span><b>{f.usd(total)}</b>{note}</span><span><b>{L.sessions(f.int(count))}</b></span></>
            : <><span><b>{L.sessions(f.int(count))}</b></span><span>{f.dshort(W.days[from])} – {f.dshort(W.days[to])}</span>
              {change === null ? null : <span className="trend">{change ? <><svg viewBox="0 0 24 24" aria-hidden="true"><path d={change > 0 ? "M6 18L18 6M9 6h9v9" : "M6 6l12 12M18 9v9H9"} /></svg><Rich text={L.compared(change > 0, f.pct(Math.abs(change) / 100), n)} /></> : L.same(n)}</span>}</>}
          {pick.project >= 0 && count ? <span><Rich text={L.perSession(f.usd(total / count))} /></span> : null}
          {lines >= 100 ? <span><Rich text={L.perLines(f.usd((total * 1000) / lines))} /></span> : null}
          {BYS.map((k) => (place[k] ? <button className="ln" key={k} onClick={() => go({ [k]: "" })}>{L.drop(place[k])}</button> : null))}
        </p>
      </div>
      <div className="picks">
        {day < 0 ? <div role="group" aria-label={L.arrangeBy}>{(["when", "what"] as const).map((k) => <button key={k} aria-pressed={arrange === k} onClick={() => go({ arrange: k })}>{L[k]}</button>)}</div> : null}
        <div role="group" aria-label={L.colorBy}>{BYS.map((k) => <button key={k} aria-pressed={by === k} onClick={() => go({ by: k })}>{L[k]}</button>)}</div>
      </div>
    </div>
    <div className="keys">{shown.map(([k, v]) => { const name = names[k] === "unknown" ? L.unknown : names[k]; return <button key={k} aria-pressed={pick[by] === k} onClick={() => go({ [by]: pick[by] === k ? "" : names[k] })}><i style={{ background: color(by, k) }} />{name}<span>{f.usd(v >= 1 ? Math.round(v) : v)}</span></button>; })}{rest || every ? <button className="rest" onClick={() => setEvery(!every)}>{every ? L.lessKeys : L.moreKeys(rest)}</button> : null}</div>
    <div className="stage" ref={host}><canvas ref={cv} tabIndex={0} role="img" aria-label={L.stage} onPointerMove={(e) => stage.current?.over(e.nativeEvent)} onPointerLeave={() => stage.current?.leave()} onClick={(e) => stage.current?.click(e)} onKeyDown={(e) => stage.current?.key(e)} /></div>
    <div className="hist">
      <Strip from={from} to={to} day={day} weekday={(d) => { const w = new Intl.DateTimeFormat(f.locale, { weekday: "long", timeZone: "UTC" }).format(new Date(W.days[d] + "T00:00:00Z")); return w[0].toUpperCase() + w.slice(1); }}
        move={(p, drag) => { dragging.current = drag; go(p.day !== undefined ? { day: W.days[p.day] } : { range: "", from: W.days[p.from!], to: W.days[p.to!] }, { replace: drag }); }} />
      <div className="span">{(["7", "30", "all"] as const).map((k) => <button key={k} aria-pressed={day < 0 && to === W.N - 1 && n === (k === "all" ? W.N : Math.min(W.N, Number(k)))} onClick={() => { dragging.current = false; go({ range: k, day: "" }); }}>{k === "7" ? L.days7 : k === "30" ? L.days30 : L.all}</button>)}</div>
    </div>
    <Tip at={tip} />
  </section>;
}
