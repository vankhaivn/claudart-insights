// Is compacting earlier cheaper: a long session replayed at the level under the handle, and beside it, on the same axis,
// what every level would have cost against now and how often it would have compacted.
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type PointerEvent } from "react";
import { advices, levelCost, type Advice } from "./answers.ts";
import { useLook, useResize } from "./context.ts";
import { SMALL, box, clamp, cut, ease, fit, font, lerp, partColor, play, rgb } from "./draw.ts";
import { Ask } from "./Questions.tsx";

const AHEAD = 33e3; // compaction fires this far below the window that is set
const TOP = 1e6;

export function Compact() {
  const { W, P, f, L } = useLook(), list = useMemo(() => advices(W), [W]);
  const [which, setWhich] = useState(0), a: Advice | undefined = list[which] ?? list[0];
  const [level, setLevel] = useState(a?.at ?? 0), [copied, setCopied] = useState(false);
  const cv = useRef<HTMLCanvasElement>(null), host = useRef<HTMLDivElement>(null), pos = useRef(a ? a.m.fires : 0), stop = useRef(() => {}), held = useRef(false), geo = useRef({ h: 0, top: 0 });
  const usd = (v: number) => f.usd(Math.round(Math.abs(v)));
  const cost = useMemo(() => (a ? a.stops.map((_, j) => levelCost(a.m, j)) : []), [a]);

  // Compared with what the replay says of the level in use, so its own stop reads as no change.
  const now = a?.now, change = (j: number) => (j === a!.current ? 0 : cost[j].all - now!.all);
  const draw = () => {
    if (!a || !now) return;
    const small = innerWidth < SMALL, [g, w, h] = fit(cv.current!), l = small ? 46 : 62, rt = small ? 16 : 32, cw = small ? 0 : clamp(w * 0.12, 96, 160), pan = small ? 118 : Math.min(300, w * 0.25) + cw + 20, top = small ? 16 : 46, pc = cw ? pan - cw - 20 : pan;
    geo.current = { h, top };
    const Y = (v: number) => lerp(h - 16, top, v / TOP), at = pos.current, x1 = w - rt - pan - (small ? 16 : 44), px = w - rt - pan;
    g.textBaseline = "middle"; font(g, 12); g.textAlign = "right";
    for (let v = 0; v <= TOP; v += 2e5) { g.fillStyle = P.hair; g.fillRect(l, Y(v), x1 - l, 1); g.fillStyle = P.muted; g.fillText(v ? f.cmp(v) : "0", l - 9, Y(v)); }
    // The long session, compacting whenever it reaches the level.
    const path: number[] = [a.m.grow[0]]; let c = a.m.grow[0], n = 0;
    for (const x of a.m.grow.slice(1)) { if (c + x > at) { path.push(-c); c = Math.min(a.m.restart, at * 0.7); n++; } c += x; path.push(c); }
    const X = (i: number) => l + (i / Math.max(1, path.length - 1)) * (x1 - l), k = rgb(partColor(P, 0)), grad = g.createLinearGradient(0, Y(at), 0, Y(0)); grad.addColorStop(0, `rgba(${k},.95)`); grad.addColorStop(1, `rgba(${k},.4)`);
    g.beginPath(); g.moveTo(l, Y(0)); path.forEach((v, i) => g.lineTo(X(v < 0 ? i - 0.5 : i), Y(Math.abs(v)))); g.lineTo(x1, Y(0)); g.closePath(); g.fillStyle = grad; g.fill();
    if (!small) { font(g, 13, 600); g.textAlign = "left"; g.fillStyle = P.onHill; g.fillText(cut(g, L.heroSays(W.M.sessions[a.m.hero]?.title || L.untitled, n), x1 - l - 28), l + 14, Y(0) - 18); }
    // What each level costs against now.
    const d = a.stops.map((_, j) => change(j)), lo = Math.min(0, ...d), hi = Math.max(0.01, ...d), pad = small ? 44 : 62, scale = (pc - 2 * pad) / (hi - lo), zero = px + pad - lo * scale, sel = Y(at), away = (y: number) => Math.abs(sel - y) > 15, tone = (v: number) => (v < 0 ? P.good : P.bad), sign = (v: number) => `${v < 0 ? "−" : "+"}${usd(v)}`;
    g.fillStyle = P.ghost; g.fillRect(zero - 0.5, Y(TOP), 1, Y(0) - Y(TOP));
    a.stops.forEach((p, j) => {
      const y = Y(p), bw = Math.abs(d[j]) * scale;
      if (j === a.current) { g.fillStyle = P.ink2; g.beginPath(); g.arc(zero, y, 4, 0, 7); g.fill(); if (away(y)) { font(g, 12, 600); g.textAlign = "left"; g.fillText(a.keep ? L.nowKeep : L.now, zero + 10, y); } return; }
      g.fillStyle = tone(d[j]); g.globalAlpha = 0.5; const bh = small ? 7 : 9; box(g, d[j] < 0 ? zero - bw : zero, y - bh / 2, bw, bh, 3); g.fill(); g.globalAlpha = 1;
      if (away(y) && (p % 100e3 === 0 || j === a.stops.length - 1) && Math.abs(d[j]) >= 0.5) { font(g, 12); g.fillStyle = P.ink2; g.textAlign = d[j] < 0 ? "right" : "left"; g.fillText(sign(d[j]), d[j] < 0 ? zero - bw - 6 : zero + bw + 6, y); }
    });
    if (!a.keep) { const y = Y(a.stops[a.at]); g.fillStyle = P.ink; g.beginPath(); g.arc(zero, y, 4, 0, 7); g.fill(); if (away(y)) { font(g, 12, 700); g.textAlign = "left"; g.fillText(L.choose, zero + 10, y); } }
    if (cw) {
      const cx = w - rt - cw, ns = cost.map((o) => o.n), per = (cw - 40) / Math.max(1, ...ns); font(g, 13, 600); g.fillStyle = P.ink2; g.textAlign = "left"; g.fillText(L.times, cx, 20); g.textAlign = "center"; g.fillText(L.moneyCol, zero, 20);
      g.fillStyle = P.ghost; g.fillRect(cx - 0.5, Y(TOP), 1, Y(0) - Y(TOP));
      a.stops.forEach((p, j) => {
        const y = Y(p), on = j === level, bw = Math.max(2, ns[j] * per); g.fillStyle = partColor(P, 1); g.globalAlpha = on ? 1 : 0.5; box(g, cx, y - (on ? 6 : 4.5), bw, on ? 12 : 9, 3); g.fill(); g.globalAlpha = 1;
        if (on || (Math.abs(Y(a.stops[level]) - y) > 15 && (p % 100e3 === 0 || !j || j === a.stops.length - 1))) { font(g, on ? 13 : 12, on ? 700 : 500); g.fillStyle = on ? P.ink : P.ink2; g.textAlign = "left"; g.fillText(f.int(ns[j]), cx + bw + 6, y); }
      });
    }
    // The handle, across both.
    const y = sel, v = change(level), bw = Math.abs(v) * scale; g.fillStyle = tone(v); box(g, v < 0 ? zero - bw : zero, y - 6, bw, 12, 4); g.fill();
    g.fillStyle = P.ink; g.fillRect(l, y - 1, px - l, 2); font(g, 14, 700);
    const text = level === a.stops.length - 1 ? L.byDefault(f.cmp(a.stops[level])) : L.compactAt(f.cmp(a.stops[level])), tw = g.measureText(text).width + 44, hx = l + (x1 - l) * (small ? 0.3 : 0.5) - tw / 2; box(g, hx, y - 17, tw, 34, 17); g.fill();
    g.fillStyle = P.page; g.textAlign = "left"; g.fillText(text, hx + 30, y + 0.5); g.lineWidth = 1.8; g.strokeStyle = P.page; g.lineCap = g.lineJoin = "round"; g.beginPath(); g.moveTo(hx + 13, y - 3); g.lineTo(hx + 17, y - 7); g.lineTo(hx + 21, y - 3); g.moveTo(hx + 13, y + 3); g.lineTo(hx + 17, y + 7); g.lineTo(hx + 21, y + 3); g.stroke();
    if (Math.abs(v) >= 0.5) { font(g, 13, 700); g.fillStyle = P.ink; g.textAlign = v < 0 ? "right" : "left"; g.fillText(sign(v), v < 0 ? zero - bw - 6 : zero + bw + 6, y); }
  };
  const drawNow = useRef(draw); drawNow.current = draw;
  const slow = useRef(true);
  // It opens at the level in use and slides to the advice; after that it follows the handle.
  useLayoutEffect(() => {
    if (!a) return;
    const from = pos.current, to = a.stops[level]; stop.current(); drawNow.current();
    stop.current = play(slow.current ? 900 : 160, (t) => { pos.current = lerp(from, to, ease(t)); drawNow.current(); }, slow.current ? 250 : 0); slow.current = false;
    return () => stop.current();
  }, [level, which, a]);
  useLayoutEffect(() => drawNow.current(), [P, f, L]);
  useEffect(() => setCopied(false), [level, which]);
  useResize(host, () => drawNow.current());
  if (!a || !now) return <Ask id="compact" answer="—" notes={[L.tooFew]} estimate><p className="none">{L.tooFew}</p></Ask>;

  const pull = (e: PointerEvent) => { const { h, top } = geo.current, v = ((h - 16 - (e.clientY - cv.current!.getBoundingClientRect().top)) / (h - 16 - top)) * TOP; setLevel(a.stops.reduce((b, p, j) => (Math.abs(p - v) < Math.abs(a.stops[b] - v) ? j : b), 0)); };
  const v = change(level), same = Math.abs(v) < 0.5, o = level === a.current ? now : cost[level], cmd = `/autocompact ${a.stops[level] / 1e3 + AHEAD / 1e3}k`, most = Math.max(...cost.map((x) => x.all), now.all), parts: [string, number][] = [[L.reading, o.read], [L.nCompact(f.int(o.n)), o.compact], [L.coldPart, o.idle]];
  return <Ask id="compact" estimate answer={same ? (a.keep && level === a.current ? L.keep(f.cmp(a.stops[level])) : L.asNow) : v < 0 ? L.cheaper(usd(v)) : L.dearer(usd(v))} tone={same ? "" : v < 0 ? "good" : "bad"}
    notes={[same && a.keep ? L.wellSet(a.m.model) : L.against(a.m.model, f.cmp(a.stops[a.current])), <b className="n" key="n">{level === a.current ? L.nCompact(f.int(now.n)) : L.insteadOf(f.int(o.n), f.int(now.n))}</b>]}>
    <div className="tips">
      {list.map((x, i) => <button key={x.m.model} data-m aria-pressed={x === a} onClick={() => { if (x === a) return; slow.current = true; pos.current = x.m.fires; setWhich(i); setLevel(x.at); }}><span>{x.m.model}</span><b>{x.keep ? L.keepAt(f.cmp(x.stops[x.current])) : L.moveTo(f.cmp(x.stops[x.at]))}</b></button>)}
      {level === a.current || level === a.stops.length - 1 ? null : <button className="cmd" onClick={() => { navigator.clipboard?.writeText(cmd).then(() => setCopied(true), () => {}); }}><code>{cmd}</code><span>{copied ? L.copyFor(a.m.model) : L.copy}</span></button>}
    </div>
    <div className="stage lift" ref={host}><canvas ref={cv} tabIndex={0} role="slider" aria-label={L.level} aria-valuemin={a.stops[0]} aria-valuemax={a.stops.at(-1)} aria-valuenow={a.stops[level]} aria-valuetext={f.cmp(a.stops[level])}
      onPointerDown={(e) => { held.current = true; e.currentTarget.setPointerCapture(e.pointerId); pull(e); }} onPointerMove={(e) => { if (held.current) pull(e); }} onPointerUp={() => { held.current = false; }} onPointerCancel={() => { held.current = false; }}
      onKeyDown={(e) => { const d = { ArrowUp: 1, ArrowDown: -1 }[e.key]; if (d) { e.preventDefault(); setLevel(clamp(level + d, 0, a.stops.length - 1)); } }} /></div>
    <div className="parts"><div className="bar">{parts.map(([k, x], i) => <div key={k} style={{ width: `${(x / most) * 100}%`, background: partColor(P, [0, 1, 2][i]) }} />)}</div><div className="lg">{parts.map(([k, x], i) => <span key={k}><i style={{ background: partColor(P, i) }} />{k}<b>{usd(x)}</b></span>)}</div></div>
  </Ask>;
}
