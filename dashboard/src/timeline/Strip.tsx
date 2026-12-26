// Every day's cost along the bottom, with a frame over the days shown: drag its middle or an edge to change them.
import { useEffect, useLayoutEffect, useRef, useState, type PointerEvent } from "react";
import { useLook, useResize } from "./context.ts";
import { SMALL, box, clamp, ease, fit, font, lerp, play } from "./draw.ts";
import { Tip, TipBody, type TipAt } from "./Tip.tsx";

export function Strip({ from, to, day, weekday, move }: { from: number; to: number; day: number; weekday: (d: number) => string; move: (p: { from?: number; to?: number; day?: number }, dragging: boolean) => void }) {
  const { W, P, f, L } = useLook();
  const cv = useRef<HTMLCanvasElement>(null), wrap = useRef<HTMLDivElement>(null), shown = useRef<[number, number] | null>(null), stop = useRef(() => {});
  const drag = useRef<{ d: number; from: number; to: number; m: "l" | "r" | "m"; inside: boolean; moved: boolean } | null>(null);
  const [tip, setTip] = useState<TipAt>(null);
  const N = W.N, geo = () => { const l = innerWidth < SMALL ? 16 : 62; return { l, w: wrap.current!.clientWidth - l - 4 }; };

  const draw = () => {
    const [g, , h] = fit(cv.current!), { l, w } = geo(), bw = w / N, mx = Math.max(...W.dayCost, 1), base = h - 18, win = shown.current!;
    const a = l + win[0] * bw, z = l + (win[1] + 1) * bw;
    g.fillStyle = P.hair; box(g, a, 2, z - a, base + 2, 7); g.fill();
    for (let d = 0; d < N; d++) { const v = Math.max(1.5, (W.dayCost[d] / mx) * (base - 12)), x = l + d * bw; g.fillStyle = d >= win[0] - 0.5 && d <= win[1] + 0.5 ? P.ink : P.ghost; box(g, x + bw * 0.18, base - v, Math.max(1, bw * 0.64), v, Math.min(2, bw * 0.3)); g.fill(); }
    if (day < 0) { g.fillStyle = P.ink; for (const x of [a, z]) { box(g, x - 2, base / 2 - 9, 4, 20, 2); g.fill(); } }
    font(g, 11.5); g.textBaseline = "middle"; g.textAlign = "left"; g.fillStyle = P.muted;
    let last = -99;
    W.days.forEach((d, i) => {
      if (i && !d.endsWith("-01")) return;
      const x = l + i * bw, t = new Intl.DateTimeFormat(f.locale, { month: innerWidth < SMALL ? "short" : "long", timeZone: "UTC" }).format(new Date(d + "T00:00:00Z")), text = t[0].toUpperCase() + t.slice(1);
      if (x - last < 74 || x + g.measureText(text).width > l + w) return;
      // The first month gives way to the next when they would touch.
      if (!i) { const n = W.days.findIndex((o, k) => k > 0 && o.endsWith("-01")); if (n > 0 && n * bw < 74) return; }
      g.fillText(text, x + 1, h - 6); last = x;
    });
  };
  const drawNow = useRef(draw); drawNow.current = draw;
  useLayoutEffect(() => {
    const goal: [number, number] = day >= 0 ? [day, day] : [from, to], was = shown.current;
    stop.current();
    if (!was || drag.current) { shown.current = goal; return drawNow.current(); }
    stop.current = play(420, (t) => { const e = ease(t); shown.current = [lerp(was[0], goal[0], e), lerp(was[1], goal[1], e)]; drawNow.current(); });
  }, [from, to, day, W, P, f]);
  useEffect(() => () => stop.current(), []);
  useResize(wrap, draw);

  const at = (e: PointerEvent) => { const { l, w } = geo(); return (e.clientX - wrap.current!.getBoundingClientRect().left - l) / (w / N); };
  const over = (e: PointerEvent) => {
    const d = at(e), o = drag.current;
    if (!o) {
      const k = Math.floor(d), near = day < 0 && (Math.abs(d - from) < 0.9 || Math.abs(d - to - 1) < 0.9);
      wrap.current!.style.cursor = near ? "ew-resize" : day < 0 && d > from && d < to + 1 ? "grab" : "pointer";
      return setTip(k >= 0 && k < N && e.pointerType !== "touch" ? { x: e.clientX, y: wrap.current!.getBoundingClientRect().top, above: true, body: <TipBody title={`${weekday(k)} ${f.dshort(W.days[k])}`} figure={f.usd(W.dayCost[k])} /> } : null);
    }
    setTip(null);
    const dx = Math.round(d - o.d), n = o.to - o.from; let a = o.from, z = o.to;
    if (dx) o.moved = true;
    if (o.m === "l") a = clamp(a + dx, 0, Math.max(0, z - 1)); else if (o.m === "r") z = clamp(z + dx, Math.min(N - 1, a + 1), N - 1); else { a = clamp(a + dx, 0, N - 1 - n); z = a + n; }
    if (a !== from || z !== to) move({ from: a, to: z }, true);
  };
  const down = (e: PointerEvent) => {
    const d = at(e);
    if (day >= 0) return move({ day: clamp(Math.floor(d), 0, N - 1) }, false);
    wrap.current!.setPointerCapture(e.pointerId);
    const reach = e.pointerType === "touch" ? 2 : 0.9;
    drag.current = { d, from, to, m: Math.abs(d - from) < reach ? "l" : Math.abs(d - to - 1) < reach ? "r" : "m", inside: d > from && d < to + 1, moved: false };
  };
  const up = (e: PointerEvent) => {
    const o = drag.current; drag.current = null;
    if (!o || o.moved || o.inside) return;
    const n = to - from, a = clamp(Math.round(at(e) - n / 2), 0, N - 1 - n);
    move({ from: a, to: a + n }, false);
  };
  return <div className="strip" ref={wrap} role="img" aria-label={L.stripLabel} onPointerMove={over} onPointerLeave={() => setTip(null)} onPointerDown={down} onPointerUp={up} onPointerCancel={() => { drag.current = null; }}><canvas ref={cv} /><Tip at={tip} /></div>;
}
