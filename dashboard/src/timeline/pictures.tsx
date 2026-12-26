// The other questions, one picture each.
import { useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { effortSteps, moneyOf, modelsOf, restsOf, subagentsOf, toolsOf, type Measure, type Rest } from "./answers.ts";
import { useLook, useResize } from "./context.ts";
import { SMALL, box, effortColor, fit, font, modelColor, onFill, partColor, projectColor, rgb, sum } from "./draw.ts";
import { Ask } from "./Questions.tsx";
import { Rich } from "./Rich.tsx";
import { Tip, TipBody, type TipAt } from "./Tip.tsx";

const css = (o: Record<string, string | number>) => o as CSSProperties;
const ink = (c: string) => onFill(rgb(c));

// Across: how long the break was. Up: what coming back cost. Breaks past the last hour drawn share a column at the end.
const FAR = 6 * 60;
export function Rests({ open }: { open: (s: number, at: number) => void }) {
  const { W, P, f, L } = useLook(), R = useMemo(() => restsOf(W), [W]), life = W.T.life, lifeText = life >= 60 ? L.hour(life / 60) : L.minutes(life);
  const cv = useRef<HTMLCanvasElement>(null), host = useRef<HTMLDivElement>(null), marks = useRef<{ r: Rest; x: number; y: number; w: number }[]>([]), base = useRef(0);
  const [hov, setHov] = useState<Rest | null>(null), [tip, setTip] = useState<TipAt>(null);
  const draw = () => {
    if (!R.cold.length) return;
    const [g, w, h] = fit(cv.current!), small = innerWidth < SMALL, l = small ? 16 : 32, b = h - 46, tail = small ? 74 : 150, end = w - l - tail - 14, x0 = Math.max(l + (life / FAR) * (end - l), l + (small ? (life < 60 ? 76 : 44) : 150)), X = (m: number) => (m <= life ? l + (m / life) * (x0 - l) : x0 + ((m - life) / (FAR - life)) * (end - x0)), roof = small ? 128 : 124, bw = R.cold.length < 40 ? (small ? 2 : 4) : small ? 1.2 : 2;
    const top = Math.max(...R.cold.map((r) => r.extra)), step = [0.1, 0.25, 0.5, 1, 2, 5, 10, 20, 50].find((s) => top / s <= 5) ?? 100;
    base.current = b;
    g.fillStyle = P.hair; box(g, x0, 10, end - x0, b - 10, 10); g.fill(); box(g, w - l - tail, 10, tail, b - 10, 10); g.fill();
    g.textBaseline = "middle"; font(g, 12);
    for (let v = step; v <= top; v += step) { const y = b - (v / top) * (b - roof); g.fillStyle = P.ghost; g.globalAlpha = 0.5; g.fillRect(x0, y, w - l - x0, 1); g.globalAlpha = 1; g.fillStyle = P.muted; g.textAlign = "right"; g.fillText(f.usd(v), x0 - 9, y); }
    marks.current = [];
    // The long ones spread over their column in order of length.
    const long = R.all.filter((r) => r.gap > FAR).sort((p, q) => p.gap - q.gap), place = (r: Rest) => (r.gap <= FAR ? X(r.gap) : w - l - tail + 8 + ((long.indexOf(r) + 0.5) / long.length) * (tail - 16));
    g.fillStyle = P.muted; g.globalAlpha = 0.45;
    for (const r of R.all) if (!r.extra) { const x = place(r); marks.current.push({ r, x, y: b - 7, w: 1 }); g.fillRect(x - 0.6, b - 7, 1.2, 7); }
    g.globalAlpha = 1;
    for (const r of [...R.cold].sort((p, q) => q.extra - p.extra)) { const x = place(r), y = b - Math.max(3, (r.extra / top) * (b - roof)); marks.current.push({ r, x, y, w: bw }); g.fillStyle = P.page; g.fillRect(x - bw - 0.7, y, bw * 2 + 1.4, b - y); g.fillStyle = r === hov ? P.ink : partColor(P, 2); box(g, x - bw, y, bw * 2, b - y, Math.min(2, bw)); g.fill(); }
    if (hov) { const m = marks.current.find((o) => o.r === hov); if (m) { g.fillStyle = P.ink; g.fillRect(m.x - bw, m.y, bw * 2, b - m.y); } }
    g.fillStyle = P.ghost; g.fillRect(l, b, w - 2 * l, 1);
    const say = (x: number, big: string, a: string, lines: string[]) => { g.textAlign = "left"; g.fillStyle = P.ink; font(g, small ? 12 : 15, 650); g.fillText(a, x, 32); font(g, small ? 22 : 34, 750); g.fillText(big, x, small ? 60 : 64); g.fillStyle = P.ink2; font(g, small ? 11.5 : 14); lines.forEach((t, k) => g.fillText(t, x, (small ? 84 : 94) + k * 17)); };
    // The free side is narrow when the window counts in hours, so its words may take two lines.
    const free = L.backWithin(lifeText), room = x0 - l - 12; font(g, small ? 12 : 15, 650);
    if (g.measureText(free).width <= room) say(l, f.usd(0), free, [L.noExtra]); else say(l, f.usd(0), `≤ ${lifeText}`, []);
    say(x0 + (small ? 12 : 18), f.usd(R.each), (small ? L.afterShort : L.backAfter)(lifeText, f.int(R.cold.length), f.int(R.long)), small ? L.why2 : [L.why]);
    font(g, 12.5); g.fillStyle = P.muted; g.textAlign = "center";
    if (life < 60) g.fillText(lifeText, x0, b + 20);
    for (let v = 60; v < FAR; v += 60) if (!small || v % 120 === 60) g.fillText(L.hour(v / 60), X(v), b + 20);
    g.fillText(L.longer(FAR / 60), w - l - tail / 2, b + 20); g.textAlign = "left"; g.fillText("0", l, b + 20);
  };
  useLayoutEffect(draw); useResize(host, draw);
  const at = (e: { clientX: number; clientY: number }) => { const r = cv.current!.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top; let best: Rest | null = null, bd = 6, by = 0; if (y > base.current + 4) return null; for (const m of marks.current) { const d = Math.hypot(Math.max(0, Math.abs(m.x - x) - m.w), Math.max(0, m.y - y)); if (d < bd || (d === bd && best && m.y > by)) { bd = d; best = m.r; by = m.y; } } return best; };
  if (!R.cold.length) return <Ask id="rest" answer="—" notes={[L.tooFew]}><p className="none">{L.tooFew}</p></Ask>;
  return <Ask id="rest" answer={L.over(lifeText)} notes={[L.restSum(f.int(R.cold.length), f.int(R.long), f.usd(Math.round(R.total)))]}>
    <div className="stage" ref={host}><canvas ref={cv} role="img" aria-label={L.restLabel} style={{ cursor: hov ? "pointer" : "" }} onPointerLeave={() => { setHov(null); setTip(null); }} onClick={(e) => { const r = hov ?? at(e); if (r) open(r.s, r.request); }}
      onPointerMove={(e) => { if (e.pointerType === "touch") return; const r = at(e), s = r && W.M.sessions[r.s]; if (r !== hov) setHov(r); setTip(r && s ? { x: e.clientX, y: e.clientY, body: <TipBody title={s.title || L.untitled} lines={[[projectColor(P, W.M, s.p), `${W.M.projects[s.p]}, ${f.dshort(s.day)}`]]} figure={f.usd(r.extra)} small={L.rest(f.dur(r.gap))} /> } : null); }} /></div>
    <Tip at={tip} />
  </Ask>;
}

// Each model as a staircase: a step per effort level, as high as one owner turn costs there.
export function Effort() {
  const { W, P, f, L, go } = useLook(), S = useMemo(() => effortSteps(W), [W]), E = W.M.efforts, top = Math.max(...S.rows.flatMap((r) => r.steps.map((s) => s.c)), 0.01);
  if (!S.jump) return <Ask id="effort" answer="—" notes={[L.tooFew]}><p className="none">{L.tooFew}</p></Ask>;
  return <Ask id="effort" answer={L.fold(S.jump.r.name, f.dec(S.jump.k))} notes={[L.fromTo(E[S.jump.r.base.e], E[S.jump.to.e]), L.harder]}>
    <div className="stairs">{S.rows.map((r) => <div className="st" key={r.m} style={css({ "--n": r.steps.length, "--mx": Math.max(...r.steps.map((s) => s.c)) / top })}>
      <div className="cols">{r.steps.map((s) => <button className="step" key={s.e} style={css({ "--f": s.c / top })} onClick={() => go({ view: "time", arrange: "what", by: "effort", effort: E[s.e], model: r.name, project: "", range: "30", day: "" })}>
        <b>{f.usd(s.c)}</b><small>{s === r.base ? L.base : <strong>{L.foldShort(f.dec(s.c / r.base.c))}</strong>}</small><i style={{ background: effortColor(P, s.e) }} /><em>{E[s.e]}</em></button>)}</div>
      <h2>{r.name}<span>{L.turns(f.int(sum(r.steps.map((s) => s.turns))))}</span></h2></div>)}</div>
  </Ask>;
}

// The whole cost as one band, the same band per model, and how the price of reading grows with the conversation.
export function Money() {
  const { W, P, f, L } = useLook(), D = useMemo(() => moneyOf(W), [W]), { all } = D;
  if (!all.c) return <Ask id="money" answer="—" notes={[L.tooFew]}><p className="none">{L.tooFew}</p></Ask>;
  const usd = (v: number) => f.usd(v >= 1 ? Math.round(v) : v), size = D.size.map((s, k) => ({ k, per: s.q >= 20 ? s.c / s.q : 0, c: s.c })), most = Math.max(...size.map((s) => s.per), 0.0001), edge = (k: number) => (k < W.M.edges.length ? L.under(f.cmp(W.M.edges[k])) : L.above(f.cmp(W.M.edges[k - 1])));
  const band = (parts: number[], c: number, big: boolean) => parts.map((v, k) => (v / c > 0.002 ? <div key={k} style={{ flexGrow: v / c, background: partColor(P, k), color: ink(partColor(P, k)) }} title={`${L.kinds[k]}: ${usd(v)}`}>{big && v / c > 0.13 ? <><b>{usd(v)}</b><span>{L.kinds[k]}</span></> : v / c > 0.1 ? f.pct(v / c) : null}</div> : null));
  return <Ask id="money" answer={f.pct(all.parts[0] / all.c)} notes={[L.forReading, D.saved > 0 ? L.savedByCache(usd(D.saved)) : null]}>
    <div className="scrolls money">
      <div className="band big">{band(all.parts, all.c, true)}</div>
      <div className="lg">{all.parts.map((v, k) => (v / all.c > 0.002 ? <span key={k}><i style={{ background: partColor(P, k) }} />{L.kinds[k]}<b>{usd(v)}</b></span> : null))}</div>
      <div className="pair">
        <div className="ranks">{D.models.map((r) => <div className="row" key={r.m}><b>{r.name}</b><div className="band">{band(r.parts, r.c, false)}</div><em>{usd(r.c)}</em></div>)}</div>
        <div className="grow"><h2>{L.bySize}<span className="key">{L.perRequest}</span></h2><div className="cols">{size.map((s) => (s.per ? <div className="step" key={s.k} style={css({ "--f": s.per / most })}><b>{f.usd3(s.per)}</b><i style={{ background: partColor(P, 0) }} /><em>{edge(s.k)}</em></div> : null))}</div></div>
      </div>
    </div>
  </Ask>;
}

// One line per figure, each model a dot where it falls, all lines starting at zero.
const MEASURES: Measure[] = ["turn", "steps", "out", "fail", "tps", "perM"];
export function Models() {
  const { W, P, f, L } = useLook(), D = useMemo(() => modelsOf(W), [W]);
  const show: Record<Measure, (v: number) => string> = { turn: f.usd, perM: f.usd, steps: f.dec, out: f.int, fail: f.pct, tps: f.int };
  if (!D.top) return <Ask id="models" answer="—" notes={[L.tooFew]}><p className="none">{L.tooFew}</p></Ask>;
  return <Ask id="models" answer={L.dearest(W.M.models[D.top[0]])} notes={[L.eachTurn(f.usd(D.top[1])), L.last30]}>
    <div className="lg wide">{D.rows.map((r) => <span key={r.m}><i style={{ background: modelColor(P, r.m) }} />{r.name}</span>)}</div>
    <div className="scrolls lines">{MEASURES.map((k) => {
      const list = D.rows.filter((r) => r.v[k] !== null).sort((a, b) => a.v[k]! - b.v[k]!), top = Math.max(...list.map((r) => r.v[k]!), 1e-9);
      if (!list.length) return null;
      // A figure drops a line for each one before it that is too near to stand beside.
      const ends: number[] = [];
      return <div className="line" key={k}><h2>{L.measures[k]}</h2><div className="track">{list.map((r) => { const x = r.v[k]! / top; const free = ends.findIndex((e) => x - e > 0.13), low = free < 0 ? ends.length : free; ends[low] = x; return <div key={r.m} className="dot" style={css({ "--x": x, "--k": low })} title={`${r.name}: ${show[k](r.v[k]!)}`}><i style={{ background: modelColor(P, r.m) }} /><b>{show[k](r.v[k]!)}</b></div>; })}</div></div>;
    })}</div>
  </Ask>;
}

export function Subagents() {
  const { W, P, f, L } = useLook(), D = useMemo(() => subagentsOf(W), [W]), M = W.M, used = M.models.map((n, m) => ({ n, m, o: sum(D.types.map((t) => t.by[m])) })).filter((x) => x.o);
  if (!D.n) return <Ask id="subagents" answer="—" notes={[L.tooFew]}><p className="none">{L.tooFew}</p></Ask>;
  const shown = D.types.slice(0, 9), more = D.types.slice(9), rows = more.length ? [...shown, { name: L.other, n: sum(more.map((t) => t.n)), by: M.models.map((_, m) => sum(more.map((t) => t.by[m]))), o: sum(more.map((t) => t.o)) }] : shown, top = Math.max(...rows.map((t) => t.o), 1), q = sum(D.efforts.map((e) => e.q));
  return <Ask id="subagents" answer={f.pct(D.share)} notes={[L.subSum(f.usd(Math.round(D.cost)), f.int(D.n)), D.moved === null ? null : L.elsewhere(f.pct(D.moved))]}>
    <div className="lg wide">{used.map((x) => <span key={x.m}><i style={{ background: modelColor(P, x.m) }} />{x.n}</span>)}<span className="quiet">{L.subRan}</span></div>
    <div className="scrolls"><div className="ranks tall">{rows.map((t) => <div className="row" key={t.name}><b>{t.name === "unknown" ? L.unknown : t.name}</b><div className="band" style={{ width: `${Math.max(1, (t.o / top) * 100)}%` }}>{t.by.map((v, m) => (v ? <div key={m} style={{ flexGrow: v / t.o, background: modelColor(P, m) }} title={`${M.models[m]}: ${f.cmp(v)}`} /> : null))}</div><em>{f.cmp(t.o)}<small>{L.nTimes(f.int(t.n))}</small></em></div>)}</div></div>
    {q ? <div className="parts"><h2>{L.subEfforts}</h2><div className="bar">{D.efforts.map((e) => <div key={e.e} style={{ width: `${(e.q / q) * 100}%`, background: effortColor(P, e.e) }} />)}</div><div className="lg">{D.efforts.map((e) => <span key={e.e}><i style={{ background: effortColor(P, e.e) }} />{M.efforts[e.e] === "unknown" ? L.unknown : M.efforts[e.e]}<b>{f.pct(e.q / q)}</b></span>)}</div></div> : null}
  </Ask>;
}

export function Tools() {
  const { W, P, f, L } = useLook(), D = useMemo(() => toolsOf(W), [W]), a = Math.max(...D.tools.map((t) => t.n), 1), b = Math.max(...D.skills.map((s) => s.n), 1);
  if (!D.tools.length) return <Ask id="tools" answer="—" notes={[L.tooFew]}><p className="none">{L.tooFew}</p></Ask>;
  return <Ask id="tools" answer={D.worst ? L.failsMost(D.worst.name.length > 18 ? D.worst.name.slice(0, 17) + "…" : D.worst.name) : L.noFails} notes={[D.worst ? L.ofFails(f.pct(D.worst.e / D.fails), f.int(D.fails)) : null, L.last30]}>
    <div className="scrolls"><div className="pair even">
      <div className="ranks"><h2>{L.tools}<span className="key"><i style={{ background: P.bad }} />{L.failedKey}</span></h2>{D.tools.slice(0, 25).map((t) => <div className="row" key={t.name}><b title={t.name}>{t.name}</b><div className="band flush" style={{ width: `${Math.max(0.6, (t.n / a) * 100)}%` }}><div style={{ flexGrow: 1 - t.e / t.n, background: P.cat[0] }} />{t.e ? <div style={{ flexGrow: t.e / t.n, background: P.bad }} /> : null}</div><em>{f.int(t.n)}<small>{t.e ? <Rich text={L.failed(f.pct(t.e / t.n))} /> : ""}</small></em></div>)}</div>
      <div className="ranks"><h2>{L.skills}<span className="key"><i style={{ background: P.cat[4] }} />{L.typed}</span><span className="key"><i style={{ background: P.cat[3] }} />{L.called}</span></h2>{D.skills.length ? D.skills.slice(0, 25).map((s) => <div className="row" key={s.name}><b title={s.name}>{s.name}</b><div className="band" style={{ width: `${Math.max(0.6, (s.n / b) * 100)}%` }}>{s.command ? <div style={{ flexGrow: s.command / s.n, background: P.cat[4] }} /> : null}{s.agent ? <div style={{ flexGrow: s.agent / s.n, background: P.cat[3] }} /> : null}</div><em>{f.int(s.n)}<small>{s.errors ? <Rich text={L.failed(f.pct(s.errors / s.n))} /> : ""}</small></em></div>) : <p className="none">{L.noSkills}</p>}</div>
    </div></div>
  </Ask>;
}
