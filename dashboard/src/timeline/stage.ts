// The timeline's picture on one canvas. Every arrangement is a list of shapes, one or more per session, and changing it moves
// a session's shapes from where they were. The further back it looks, the more it gathers: by hour up to ten days, a
// calendar up to six weeks, then a stack per week, and per month past half a year.
import type { Fmt } from "../format.ts";
import { squarify } from "../treemap.ts";
import { SMALL, box, calm, clamp, cut, ease, effortColor, fit, font, lerp, modelColor, onFill, projectColor, rgb, sum, type G, type Palette, type RGB } from "./draw.ts";
import type { Words } from "./strings.ts";
import { cells, costOf, fits, groupCells, keyOf, type By, type Cell, type DayRows, type Dated, type Pick, type Stretch, type World } from "./world.ts";

export const BEAT = 4; // minutes of one step of a day's waves, as src/timeline.mjs counts them
const HOURS = 10, CALENDAR = 42, WEEKS = 182;
export type Mode = "hours" | "cal" | "weeks" | "months" | "what" | "day";
export type View = { from: number; to: number; day: number; arrange: "when" | "what"; by: By; pick: Pick };
export type Zone = { from: number; to: number; x: number; y: number; w: number; h: number; v: number; bx?: number; bw?: number; by?: number; base?: number };
type Geo = { x: number; y: number; w: number; h: number; r: number; wave: number; a: number; on: number; col: RGB };
type Shape = { id: string; s: number; v: number; day: number; x: Stretch | null; to: Geo; from: Geo | null; cur: Geo | null; out: boolean; delay: number };
type Label = { x: number; y: number; max: number; kind: "cell" | "turn" | "group" | "part" | "lane"; text: string; cost: string; shape?: Shape; right?: boolean; on: boolean };
export type Hooks = { open: (s: number, from: DOMRect, color: string) => void; enter: (z: Zone) => void; tip: (at: { s: number; v: number; day: number } | Zone | null, x: number, y: number) => void };

export const modeOf = (v: View): Mode => {
  const n = v.to - v.from;
  return v.day >= 0 ? "day" : v.arrange === "what" ? "what" : n < HOURS ? "hours" : n < CALENDAR ? "cal" : n < WEEKS ? "weeks" : "months";
};
const isSession = (z: { s: number } | Zone): z is { s: number; v: number; day: number } => "s" in z;
export { isSession };
const SKY = [[0, "night"], [0.2, "night"], [0.29, "dawn"], [0.4, "noon"], [0.66, "noon"], [0.78, "dawn"], [0.9, "night"], [1, "night"]] as const;

export class Stage {
  private W!: World; private V!: View; private P!: Palette; private f!: Fmt; private L!: Words;
  private w = 0; private h = 0; private mode: Mode = "hours";
  private shapes: Shape[] = []; private labels: Label[] = []; private links: [number, number, number][] = [];
  zones: Zone[] = [];
  private sky = { v: 1, h: 0 }; private skyFrom = { v: 1, h: 0 }; private skyTo = { v: 1, h: 0 };
  private anim = 0; private appear = 1; private waves: DayRows | null = null; private peak = 1;
  private hov: Shape | null = null; private zone: Zone | null = null;
  private cv: HTMLCanvasElement; private hooks: Hooks;
  constructor(cv: HTMLCanvasElement, hooks: Hooks) { this.cv = cv; this.hooks = hooks; }

  private date = (d: number) => new Date(this.W.days[d] + "T00:00:00Z");
  private words = (d: number, o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat(this.f.locale, { ...o, timeZone: "UTC" }).format(this.date(d));
  dm = (d: number) => this.words(d, { day: "numeric", month: "numeric" });
  weekday = (d: number, long = false) => { const t = this.words(d, { weekday: long ? "long" : "short" }); return t[0].toUpperCase() + t.slice(1); };
  private color = (by: By, k: number) => (by === "project" ? projectColor(this.P, this.W.M, k) : by === "model" ? modelColor(this.P, k) : effortColor(this.P, k));
  private name = (s: number) => this.W.M.sessions[s].title || this.L.untitled;
  private get small() { return innerWidth < SMALL; }
  private get frame() { return this.small ? { l: 34, r: 12, t: 6, b: 26 } : { l: 62, r: 32, t: 6, b: 34 }; }

  show(W: World, V: View, P: Palette, f: Fmt, L: Words, ms: number) {
    Object.assign(this, { W, V, P, f, L });
    const r = this.cv.parentElement!.getBoundingClientRect();
    this.w = r.width; this.h = r.height; this.mode = modeOf(V); this.hov = this.zone = null; this.hooks.tip(null, 0, 0);
    if (this.w < 40 || this.h < 40) return;
    const old = this.shapes; this.labels = []; this.links = []; this.zones = [];
    const next: Shape[] = [];
    this.layout(next);
    this.move(old, next, ms);
  }
  setWaves(rows: DayRows) { this.waves = rows; this.peak = Math.max(1, ...Object.values(rows).flatMap((x) => Object.values(x))) * 0.8; if (!this.anim) this.draw(); }
  stop() { cancelAnimationFrame(this.anim); this.anim = 0; }

  private put(out: Shape[], id: string, s: number, v: number, day: number, k: RGB, on: boolean, g: { x: number; y: number; w: number; h: number; r: number; wave?: number }, x: Stretch | null = null) {
    const sh: Shape = { id, s, v, day, x, to: { wave: 0, ...g, a: 1, on: on ? 1 : 0, col: k }, from: null, cur: null, out: false, delay: 0 };
    out.push(sh);
    return sh;
  }
  // The cells of a day, a week or a group filling one box, gathered by what they are colored by.
  private pack(out: Shape[], list: Cell[], id: string, day: number, b: { x: number; y: number; w: number; h: number }, rows: boolean) {
    const by = this.V.by, groups = groupCells(list, (c) => c.k), total = sum(groups.map((g) => g.v));
    let y = b.y + b.h;
    const rects = rows ? groups.map((g) => { const h = (g.v / total) * b.h; y -= h; return { x: b.x, y, w: b.w, h }; }) : squarify(groups.map((g) => g.v), b);
    groups.forEach((g, i) => this.fill(out, g.cells, id, day, rects[i], () => rgb(this.color(by, g.k)), 1.5));
  }
  private fill(out: Shape[], list: Cell[], id: string, day: number, b: { x: number; y: number; w: number; h: number }, col: (c: Cell) => RGB, gap: number) {
    const rects = squarify(list.map((c) => c.v), b);
    return list.map((c, i) => {
      const o = rects[i], g = Math.min(gap, o.w * 0.25, o.h * 0.25);
      return this.put(out, `${id}${c.id}`, c.s, c.v, day, col(c), c.on, { x: o.x, y: o.y, w: Math.max(0.6, o.w - g), h: Math.max(0.6, o.h - g), r: Math.min(4, o.w * 0.2, o.h * 0.2) });
    });
  }

  private layout(out: Shape[]) {
    const { W, V } = this, b = this.frame, iw = this.w - b.l - b.r, ih = this.h - b.t - b.b, small = this.small;
    const F = W.facts.filter((f) => (V.day >= 0 ? f.di === V.day : f.di >= V.from && f.di <= V.to));
    this.skyTo = { v: this.mode === "hours" ? 1 : 0, h: this.mode === "day" ? 1 : 0 };
    if (this.mode === "day") return this.layoutDay(out, F, b, iw, ih);
    if (this.mode === "what") return this.layoutWhat(out, F);
    if (this.mode === "hours") return this.layoutHours(out, F, b, iw, ih);
    const L = small ? 16 : 32, w0 = this.w - 2 * L, byDay = new Map<number, Dated[]>();
    for (const f of F) (byDay.get(f.di) ?? byDay.set(f.di, []).get(f.di)!).push(f);
    const monday = (d: number) => d - ((this.date(d).getUTCDay() + 6) % 7);
    if (this.mode === "cal") {
      const m0 = monday(V.from), rows = Math.floor((V.to - m0) / 7) + 1, gp = small ? 3 : 6, cw = (w0 + gp) / 7, top = 24, rh = (this.h - top - 6 + gp) / rows, lab = small ? 18 : 27, pd = small ? 3 : 8;
      const bw = cw - gp - 2 * pd, bh = rh - gp - lab - pd, mx = Math.max(...W.dayCost.slice(V.from, V.to + 1), 1);
      for (let d = V.from; d <= V.to; d++) {
        const c = d - monday(d), k = Math.floor((d - m0) / 7), z: Zone = { from: d, to: d, v: 0, x: L + c * cw, y: top + k * rh, w: cw - gp, h: rh - gp }, own = byDay.get(d) ?? [];
        z.v = costOf(own.filter((f) => fits(W, V.pick, f))); this.zones.push(z);
        if (!W.dayCost[d]) continue;
        const s = Math.sqrt(W.dayCost[d] / mx), w = Math.max(4, bw * s), h = Math.max(4, bh * s);
        this.pack(out, cells(W, own, V.by, V.pick), `d${d}|`, d, { x: z.x + pd, y: z.y + z.h - pd - h, w, h }, false);
      }
      return;
    }
    // Weeks, or months, as stacks side by side.
    const spans: [number, number][] = [];
    for (let d = V.from; d <= V.to;) {
      const D = this.date(d), end = this.mode === "weeks" ? monday(d) + 6 : d + new Date(Date.UTC(D.getUTCFullYear(), D.getUTCMonth() + 1, 0)).getUTCDate() - D.getUTCDate();
      spans.push([d, Math.min(end, V.to)]); d = end + 1;
    }
    const cw = w0 / spans.length, w = Math.min(cw - (small ? 4 : Math.min(14, cw * 0.2)), 132), base = this.h - 34, cost = spans.map(([x, y]) => sum(W.dayCost.slice(x, y + 1))), mx = Math.max(...cost, 1);
    spans.forEach(([x, y], i) => {
      const own = Array.from({ length: y - x + 1 }, (_, k) => byDay.get(x + k) ?? []).flat(), h = Math.max(3, (cost[i] / mx) * (base - 34));
      const z: Zone = { from: x, to: y, v: costOf(own.filter((f) => fits(W, V.pick, f))), x: L + i * cw, y: 4, w: cw, h: this.h - 6, bx: L + i * cw + (cw - w) / 2, bw: w, by: base - h, base };
      this.zones.push(z);
      if (cost[i]) this.pack(out, cells(W, own, V.by, V.pick), `w${x}|`, -1, { x: z.bx!, y: z.by!, w, h }, true);
    });
  }

  // What each session cost on a day, the value most of it went to, and whether any of it is selected.
  private perSessionDay(F: Dated[]) {
    const { W, V } = this, out = new Map<string, { v: number; mine: number; k: Map<number, number>; km: Map<number, number> }>();
    for (const f of F) {
      const id = `${f.s}|${f.di}`, o = out.get(id) ?? out.set(id, { v: 0, mine: 0, k: new Map(), km: new Map() }).get(id)!, k = keyOf(W, V.by, f);
      o.v += f.c; o.k.set(k, (o.k.get(k) ?? 0) + f.c + 1e-9);
      if (fits(W, V.pick, f)) { o.mine += f.c + 1e-9; o.km.set(k, (o.km.get(k) ?? 0) + f.c + 1e-9); }
    }
    return (s: number, d: number) => {
      const o = out.get(`${s}|${d}`);
      if (!o) return null;
      return { v: o.v, mine: o.mine, on: o.mine > 0, col: rgb(this.color(V.by, [...(o.mine ? o.km : o.k)].sort((a, b) => b[1] - a[1])[0][0])) };
    };
  }

  private layoutHours(out: Shape[], F: Dated[], b: { l: number; t: number }, iw: number, ih: number) {
    const { W, V } = this, n = V.to - V.from + 1, cw = iw / n, of = this.perSessionDay(F), by = new Map<number, Stretch[]>();
    for (let i = 0; i < n; i++) this.zones.push({ from: V.from + i, to: V.from + i, v: 0, x: b.l + i * cw, y: 0, w: cw, h: this.h });
    for (const p of W.stretches) if (p.d >= V.from && p.d <= V.to) (by.get(p.d) ?? by.set(p.d, []).get(p.d)!).push(p);
    const most = Math.max(60, ...[...by].flatMap(([d, list]) => list.map((p) => of(p.s, d)?.v ?? 0)));
    for (const [d, list] of by) {
      // Sessions at work at the same time share the day's width.
      let grp: { p: Stretch; c: number; w: number; o: NonNullable<ReturnType<typeof of>> }[] = [], end = -1, cols: { end: number; w: number; x: number; s: number }[] = [];
      const flush = () => {
        const gap = cols.length > 1 ? Math.min(2, cw * 0.05) : 0, tot = sum(cols.map((c) => c.w)) + gap * (cols.length - 1), k = Math.min(1, (cw * 0.92) / tot);
        let x = (cw - tot * k) / 2;
        for (const c of cols) { c.x = x; x += (c.w + gap) * k; }
        for (const { p, c, w: raw, o } of grp) {
          const col = cols[c], w = raw * k, y = b.t + (p.a / 1440) * ih;
          const sh = this.put(out, `h${p.s}|${d}|${p.a}`, p.s, o.on ? o.mine : o.v, d, o.col, o.on, { x: b.l + (d - V.from) * cw + col.x + (col.w * k - w) / 2, y, w, h: Math.max(3.5, Math.min((p.n / 1440) * ih, b.t + ih - y) - 1), r: Math.min(w / 2, 6) }, p);
          const g = sh.to, text = this.name(p.s), cost = this.f.usd(sh.v);
          if (g.w > 60 && g.h > 34) this.labels.push({ kind: "cell", shape: sh, x: g.x + 9, y: g.y + 20, max: g.w - 18, text, cost, on: o.on });
          else if (g.w > 17 && g.h > 76) this.labels.push({ kind: "turn", shape: sh, x: g.x + g.w / 2, y: g.y + 10, max: g.h - 20, text, cost, on: o.on });
        }
        grp = []; cols = [];
      };
      for (const p of list.sort((x, y) => x.a - y.a)) {
        const o = of(p.s, d);
        if (!o) continue;
        const stop = p.a + Math.max(p.n, 8);
        if (p.a >= end && grp.length) flush();
        const w = clamp(Math.sqrt(o.v / most) * cw * 0.72, Math.min(5, cw * 0.2), cw * 0.72);
        let c = cols.findIndex((x) => x.end <= p.a);
        if (c < 0) { c = cols.length; cols.push({ end: 0, w: 0, x: 0, s: p.s }); }
        cols[c].end = stop; cols[c].w = Math.max(cols[c].w, w);
        grp.push({ p, c, w, o }); end = Math.max(end, stop);
      }
      flush();
    }
  }

  // One day: time runs across, each session has a lane, and its stretches are waves of output.
  private layoutDay(out: Shape[], F: Dated[], b: { l: number; r: number; t: number }, iw: number, ih: number) {
    const { W, V } = this, g = this.cv.getContext("2d")!, of = this.perSessionDay(F), by = new Map<number, Stretch[]>();
    for (const p of W.stretches) if (p.d === V.day && of(p.s, p.d)) (by.get(p.s) ?? by.set(p.s, []).get(p.s)!).push(p);
    font(g, 13, 600);
    const X = (m: number) => b.l + (m / 1440) * iw, lanes: [number, number][][] = [], wide = this.w - b.r - 10;
    const rows = [...by].map(([s, ps]) => {
      ps.sort((x, y) => x.a - y.a);
      const x = X(ps[0].a), end = Math.max(x + 3, X(ps.at(-1)!.a + ps.at(-1)!.n)), o = of(s, V.day)!, text = cut(g, this.name(s), Math.min(320, iw * 0.6)), tw = g.measureText(text).width + 62;
      return { s, ps, x, end, o, text, tw, flip: x + tw > wide };
    }).sort((x, y) => x.x - y.x).map((r) => {
      const left = r.flip ? Math.min(r.x, r.end - r.tw) : r.x, right = Math.max(r.end, r.flip ? r.end : r.x + r.tw);
      let k = lanes.findIndex((list) => list.every((o) => left > o[1] + 14 || right < o[0] - 14));
      if (k < 0) { k = lanes.length; lanes.push([]); }
      lanes[k].push([left, right]);
      return { ...r, lane: k };
    });
    const n = lanes.length || 1, lh = Math.min(96, (ih - 8) / n), y0 = b.t + 8 + (Math.max(0, ih - 8 - lh * n) / 2) * 0.5, lab = lh > 28 ? 18 : 0;
    for (const r of rows) {
      const top = y0 + r.lane * lh, v = r.o.on ? r.o.mine : r.o.v, h = Math.max(6, lh - lab - (lh > 50 ? 10 : 5));
      if (r.ps.length > 1) this.links.push([r.x, r.end, top + lab + 1 + h / 2]);
      for (const p of r.ps) this.put(out, `t${r.s}|${p.a}`, r.s, v, V.day, r.o.col, r.o.on, { x: X(p.a), y: top + lab + 1, w: Math.max(3, Math.min((p.n / 1440) * iw, b.l + iw - X(p.a))), h, r: 3, wave: 1 }, p);
      if (lab) this.labels.push({ kind: "lane", text: r.text, cost: this.f.usd(v), x: r.flip ? Math.min(r.end, wide) : r.x, y: top + 14, max: 999, right: r.flip, on: r.o.on });
    }
  }

  // Where the money went: area is cost. Model and effort always come together, effort inside the model.
  private layoutWhat(out: Shape[], F: Dated[]) {
    const { W, V } = this, nest = V.by !== "project", l = this.small ? 16 : 32, list = cells(W, F, V.by, V.pick, nest), groups = groupCells(list, (c) => c.k);
    const label = (kind: "group" | "part", text: string, v: number, x: number, y: number, max: number) => this.labels.push({ kind, text, cost: this.f.usd(Math.round(v)), x, y, max, on: true });
    const named = (cs: Shape[]) => { for (const c of cs) if (c.to.w > 62 && c.to.h > 32) this.labels.push({ kind: "cell", shape: c, x: c.to.x + 9, y: c.to.y + 20, max: c.to.w - 18, text: this.name(c.s), cost: this.f.usd(c.v), on: c.to.on > 0 }); };
    squarify(groups.map((g) => g.v), { x: l, y: 2, w: this.w - 2 * l + (nest ? 14 : 8), h: this.h - (nest ? 4 : 8) }).forEach((r, i) => {
      const g = groups[i], tag = r.w > (nest ? 52 : 70) && r.h > 64, y = r.y + (tag ? 26 : 0), w = Math.max(2, r.w - (nest ? 14 : 8)), h = Math.max(2, r.h - (tag ? 26 : 0) - (nest ? 12 : 8));
      if (tag) label("group", nest ? W.M.models[g.k] : W.M.projects[g.k], g.v, r.x, r.y + 18, r.w - 8);
      if (!nest) return named(this.fill(out, g.cells, "", -1, { x: r.x, y, w, h }, () => rgb(this.color("project", g.k)), 2));
      const inner = groupCells(g.cells, (c) => c.k2);
      squarify(inner.map((e) => e.v), { x: r.x, y, w: w + 5, h: h + 5 }).forEach((q, j) => {
        const e = inner[j], t = q.w > 58 && q.h > 56;
        if (t) label("part", W.M.efforts[e.k] ?? this.L.unknown, e.v, q.x, q.y + 15, q.w - 8);
        named(this.fill(out, e.cells, "", -1, { x: q.x, y: q.y + (t ? 22 : 0), w: Math.max(2, q.w - 5), h: Math.max(2, q.h - (t ? 22 : 0) - 5) }, () => rgb(V.by === "model" ? this.color("model", g.k) : this.color("effort", e.k)), 2));
      });
    });
  }

  private move(old: Shape[], next: Shape[], ms: number) {
    this.stop();
    // Each new shape starts from its own place before, else from another shape of its session, else it fades in.
    const same = new Map(old.filter((o) => !o.out).map((o) => [o.id, o])), byS = new Map<number, Shape[]>(), used = new Set<Shape>();
    for (const o of old) if (o.cur && !o.out) (byS.get(o.s) ?? byS.set(o.s, []).get(o.s)!).push(o);
    const rises = this.mode === "hours";
    for (const n of next) {
      const o = same.get(n.id) ?? byS.get(n.s)?.find((x) => !used.has(x)) ?? byS.get(n.s)?.[0];
      if (o?.cur) { used.add(o); n.from = { ...o.cur }; } else n.from = { ...n.to, a: 0, ...(rises ? { h: 0 } : {}) };
      n.delay = clamp((n.to.x / this.w) * 0.28 + (n.s % 7) * 0.012, 0, 0.36);
    }
    const gone = old.filter((o) => o.cur && !used.has(o) && !o.out).map((o) => ({ ...o, out: true, from: { ...o.cur! }, to: { ...o.cur!, a: 0 }, delay: 0 }));
    this.shapes = [...gone, ...next]; this.skyFrom = { ...this.sky }; this.appear = 0;
    const len = calm() ? 0 : ms, t0 = performance.now();
    const tick = (now: number) => {
      const t = len ? clamp((now - t0) / len, 0, 1) : 1;
      for (const p of this.shapes) {
        const e = ease(clamp((t - p.delay) / (p.out ? 0.45 : 0.64), 0, 1)), f = p.from!, o = p.to;
        p.cur = { x: lerp(f.x, o.x, e), y: lerp(f.y, o.y, e), w: lerp(f.w, o.w, e), h: lerp(f.h, o.h, e), r: lerp(f.r, o.r, e), wave: lerp(f.wave, o.wave, e), a: lerp(f.a, o.a, e), on: lerp(f.on, o.on, e), col: [0, 1, 2].map((i) => lerp(f.col[i], o.col[i], e)) as RGB };
      }
      const e = ease(t);
      this.sky = { v: lerp(this.skyFrom.v, this.skyTo.v, e), h: lerp(this.skyFrom.h, this.skyTo.h, e) };
      this.appear = clamp((t - 0.7) / 0.3, 0, 1);
      if (t < 1) this.anim = requestAnimationFrame(tick); else { this.anim = 0; this.shapes = next; }
      this.draw();
    };
    if (len) this.anim = requestAnimationFrame(tick); else tick(t0);
  }

  // A stretch as a wave: its height follows the output, one beat every four minutes.
  private wave(g: G, p: Shape, c: Geo) {
    const mid = c.y + c.h / 2, x = p.x, env = x && this.waves?.[this.W.M.sessions[p.s].id];
    if (!x || !env) return box(g, c.x, lerp(c.y, mid - 1.5, c.wave), c.w, lerp(c.h, 3, c.wave), c.r);
    const n = Math.max(1, Math.ceil((x.n + 0.01) / BEAT)), i0 = Math.floor(x.a / BEAT), m = Math.max(1, Math.ceil(n / Math.max(1, c.w / 2.2))), top: number[] = [];
    for (let i = 0; i < n; i += m) { let v = 0; for (let j = 0; j < m; j++) v = Math.max(v, env[i0 + i + j] ?? 0); top.push((lerp(1, Math.max(2.6 / c.h, Math.min(1, (v / this.peak) ** 0.7)), c.wave) * c.h) / 2); }
    if (top.length < 3) { const h = Math.max(...top); return box(g, c.x, mid - h, c.w, h * 2, 2); }
    const dx = c.w / top.length;
    g.beginPath(); g.moveTo(c.x, mid);
    for (const s of [-1, 1]) {
      const pts = top.map((h, i) => [c.x + dx * (i + 0.5), mid + s * h]);
      if (s > 0) pts.reverse();
      let q = [s < 0 ? c.x : c.x + c.w, mid];
      for (const z of [...pts, [s < 0 ? c.x + c.w : c.x, mid]]) { const mx = (q[0] + z[0]) / 2; g.bezierCurveTo(mx, q[1], mx, z[1], z[0], z[1]); q = z; }
    }
    g.closePath();
  }

  draw() {
    const { P, W, V } = this;
    if (!W || !this.w) return;
    const [g, w, h] = fit(this.cv), b = this.frame, iw = w - b.l - b.r, ih = h - b.t - b.b, small = this.small, still = !this.anim;
    const sky = (a: number, grad: CanvasGradient) => { if (a < 0.01) return; g.globalAlpha = a; for (const [o, k] of SKY) grad.addColorStop(o, P[k]); g.fillStyle = grad; box(g, b.l, b.t, iw, ih, 10); g.fill(); g.globalAlpha = 1; };
    sky(this.sky.v, g.createLinearGradient(0, b.t, 0, b.t + ih)); sky(this.sky.h, g.createLinearGradient(b.l, 0, b.l + iw, 0));
    g.textBaseline = "middle";
    const hour = (k: number) => (small ? String(k) : k + ":00");
    if (this.mode === "hours") {
      g.globalAlpha = clamp(this.sky.v * 2 - 1, 0, 1);
      const n = V.to - V.from + 1, cw = iw / n;
      if (this.zone && still) { g.fillStyle = P.hair; box(g, this.zone.x, b.t, cw, ih, 4); g.fill(); }
      g.fillStyle = P.hair; for (let i = 1; i < n; i++) g.fillRect(b.l + i * cw, b.t, 1, ih);
      font(g, 12); g.textAlign = "right";
      for (let k = 0; k <= 24; k += 6) { const y = b.t + (k / 24) * ih; g.fillStyle = P.muted; g.fillText(hour(k), b.l - 9, clamp(y, b.t + 7, b.t + ih - 6)); if (k % 24) { g.fillStyle = P.hair; g.fillRect(b.l, y, iw, 1); } }
      g.textAlign = "center";
      const every = Math.ceil((small ? 38 : 60) / cw);
      for (let i = 0; i < n; i++) { const d = V.from + i, hv = this.zone?.from === d; if ((n - 1 - i) % every) continue; font(g, 12.5, hv ? 700 : 500); g.fillStyle = hv ? P.ink : P.muted; g.fillText(small ? `${this.words(d, { weekday: "narrow" })} ${this.date(d).getUTCDate()}` : `${this.weekday(d)} ${this.dm(d)}`, clamp(b.l + (i + 0.5) * cw, b.l + 18, w - b.r - 16), h - b.b + 17); }
      g.globalAlpha = 1;
    } else if (this.mode === "day") {
      g.globalAlpha = clamp(this.sky.h * 2 - 1, 0, 1); g.textAlign = "center"; font(g, 12);
      for (let k = 0; k <= 24; k += small ? 6 : 3) { const x = b.l + (k / 24) * iw; if (k % 24) { g.fillStyle = P.hair; g.fillRect(x, b.t, 1, ih); } g.fillStyle = P.muted; g.fillText(hour(k), clamp(x, b.l + 12, w - b.r - 14), h - b.b + 17); }
      g.globalAlpha = this.appear; g.fillStyle = P.ghost; for (const [x0, x1, y] of this.links) g.fillRect(x0, y - 0.5, x1 - x0, 1);
      g.globalAlpha = 1;
    } else if (this.mode !== "what") this.drawZones(g, still, small);

    for (const p of this.shapes) {
      const c = p.cur;
      if (!c || c.a < 0.01) continue;
      if (c.wave > 0.02) this.wave(g, p, c); else box(g, c.x, c.y, c.w, c.h, c.r);
      if (c.on > 0.01) { g.globalAlpha = c.a * c.on; g.fillStyle = `rgb(${c.col.map(Math.round)})`; g.fill(); }
      if (c.on < 0.99) { g.globalAlpha = c.a * (1 - c.on); g.strokeStyle = P.ghost; g.lineWidth = 1; g.stroke(); }
      if (still && this.hov && this.hov.s === p.s && this.hov.id === p.id) { g.globalAlpha = 1; g.strokeStyle = P.ink; g.lineWidth = 2; g.stroke(); }
      g.globalAlpha = 1;
    }
    const today = W.N - 1;
    if ((this.mode === "hours" && V.to === today) || (this.mode === "day" && V.day === today)) {
      g.fillStyle = P.ink; g.globalAlpha = this.appear;
      if (this.mode === "hours") { const cw = iw / (V.to - V.from + 1); g.fillRect(b.l + iw - cw + 1, b.t + (W.T.now / 1440) * ih, cw - 2, 1.5); } else g.fillRect(b.l + (W.T.now / 1440) * iw, b.t, 1.5, ih);
      g.globalAlpha = 1;
    }
    if (this.appear > 0.01) { g.globalAlpha = this.appear; g.textBaseline = "alphabetic"; for (const l of this.labels) this.label(g, l); g.globalAlpha = 1; }
    if (!this.shapes.length && still) { font(g, 15); g.textAlign = "center"; g.textBaseline = "middle"; g.fillStyle = P.ink2; g.fillText(this.L.empty, w / 2, h / 2); }

  }

  private drawZones(g: G, still: boolean, small: boolean) {
    const { P, f } = this, L = small ? 16 : 32;
    g.globalAlpha = still ? 1 : this.appear;
    if (this.mode === "cal") {
      const cw = (this.w - 2 * L + (small ? 3 : 6)) / 7, day = (c: number) => { const t = new Intl.DateTimeFormat(f.locale, { weekday: small ? "short" : "long", timeZone: "UTC" }).format(new Date(Date.UTC(2024, 0, 1 + c))); return t[0].toUpperCase() + t.slice(1); };
      font(g, 12); g.textAlign = "left"; g.fillStyle = P.muted; for (let c = 0; c < 7; c++) g.fillText(day(c), L + c * cw + (small ? 3 : 8), 11);
    }
    for (const z of this.zones) {
      const hv = this.zone === z && still;
      if (this.mode === "cal") {
        const D = this.date(z.from), wk = D.getUTCDay() % 6 === 0, ty = z.y + (small ? 10 : 15);
        g.fillStyle = wk ? P.dawn : P.noon; box(g, z.x, z.y, z.w, z.h, small ? 5 : 9); g.fill();
        if (hv || z.from === this.W.N - 1) { g.strokeStyle = hv ? P.ink : P.ghost; g.lineWidth = hv ? 2 : 1.5; g.stroke(); }
        g.textAlign = "left"; font(g, small ? 11.5 : 13, 650); g.fillStyle = P.ink; g.fillText(D.getUTCDate() === 1 || z.from === this.V.from ? this.dm(z.from) : String(D.getUTCDate()), z.x + (small ? 4 : 9), ty);
        if (!small && z.v >= 0.5) { g.textAlign = "right"; font(g, 12.5, 650); g.fillStyle = P.ink; g.fillText(f.usd(Math.round(z.v)), z.x + z.w - 9, ty); }
        continue;
      }
      if (hv) { g.fillStyle = P.hair; box(g, z.x, z.y, z.w, z.h, 9); g.fill(); }
      const mid = z.bx! + z.bw! / 2; g.textAlign = "center"; font(g, small ? 11 : 14, 700); g.fillStyle = P.ink;
      if (z.w > 42 && z.v >= 0.5) g.fillText(f.usd(Math.round(z.v)), mid, z.by! - 13);
      const i = this.zones.indexOf(z), every = Math.ceil((small ? 32 : 44) / z.w);
      if ((this.zones.length - 1 - i) % every && !hv) continue;
      font(g, small ? 10.5 : 12.5, hv ? 650 : 500); g.fillStyle = hv ? P.ink : P.muted;
      g.fillText(this.span(z, z.w < 84), mid, z.base! + 18);
    }
    g.globalAlpha = 1;
  }
  span(z: Zone, short = false) {
    if (this.mode === "months") return this.words(z.from, { month: short ? "short" : "long" });
    return short || z.from === z.to ? this.dm(z.from) : `${this.dm(z.from)} – ${this.dm(z.to)}`;
  }

  private label(g: G, l: Label) {
    const { P } = this;
    g.textAlign = "left";
    if (l.kind === "group" || l.kind === "part") {
      const big = l.kind === "group";
      font(g, big ? 16 : 13, big ? 700 : 600); g.fillStyle = big ? P.ink : P.ink2;
      const text = cut(g, l.text, l.max), w = g.measureText(text).width; if (!text) return;
      g.fillText(text, l.x, l.y); font(g, big ? 14.5 : 13, 500);
      if (w + 8 + g.measureText(l.cost).width < l.max) { g.fillStyle = big ? P.ink : P.ink2; g.fillText(l.cost, l.x + w + 8, l.y); }
      return;
    }
    if (l.kind === "lane") {
      font(g, 12.5, 450); const cw = g.measureText(l.cost).width; font(g, 13, 600); const tw = g.measureText(l.text).width, x = Math.max(this.frame.l, l.right ? l.x - tw - 7 - cw : l.x);
      g.fillStyle = l.on ? P.ink : P.muted; g.fillText(l.text, x, l.y); font(g, 12.5, 600); g.fillStyle = l.on ? P.ink : P.muted; g.fillText(l.cost, x + tw + 7, l.y);
      return;
    }
    if (!l.on) return;
    g.fillStyle = onFill(l.shape!.to.col); font(g, 13, 600);
    if (l.kind === "turn") {
      const text = cut(g, l.text, l.max), tw = g.measureText(text).width; if (!text) return;
      g.save(); g.translate(l.x, l.y); g.rotate(Math.PI / 2); g.textBaseline = "middle"; g.fillText(text, 0, 0); font(g, 12, 450);
      if (text === l.text && tw + g.measureText(l.cost).width + 8 < l.max) g.fillText(l.cost, tw + 8, 0);
      return g.restore();
    }
    // As many lines of the name as fit, the last one cut, then the cost when a line is left for it.
    const room = Math.max(1, Math.floor((l.shape!.to.h - 14) / 17)), lines: string[] = [""];
    for (const o of l.text.split(/\s+/)) { const t = (lines.at(-1) + " " + o).trim(); if (g.measureText(t).width <= l.max || !lines.at(-1)) lines[lines.length - 1] = t; else lines.push(o); }
    const keep = Math.min(lines.length, Math.min(room > 2 ? room - 1 : room, 4)), shown = lines.slice(0, keep);
    if (lines.length > keep) shown[keep - 1] = lines.slice(keep - 1).join(" ");
    shown.map((t) => cut(g, t, l.max)).forEach((t, i) => g.fillText(t, l.x, l.y + i * 17));
    if (room > keep) { font(g, 12, 450); if (g.measureText(l.cost).width <= l.max) g.fillText(l.cost, l.x, l.y + keep * 17); }
  }

  get gathered() { return this.mode === "cal" || this.mode === "weeks" || this.mode === "months"; }
  private hit(x: number, y: number) {
    let best: Shape | null = null, bd = 6;
    for (const p of this.shapes) {
      const c = p.cur; if (!c || c.a < 0.5) continue;
      const top = c.wave > 0.5 ? c.y - 18 : c.y, d = Math.hypot(Math.max(c.x - x, 0, x - c.x - c.w), Math.max(top - y, 0, y - c.y - c.h));
      if (!d) return p; if (d < bd) { bd = d; best = p; }
    }
    return best;
  }
  private at(e: { clientX: number; clientY: number }) {
    const r = this.cv.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top;
    return { p: this.gathered ? null : this.hit(x, y), z: this.zones.find((o) => x >= o.x && x < o.x + o.w && y >= o.y && y < o.y + o.h) ?? null };
  }
  over(e: PointerEvent) {
    if (this.anim || e.pointerType === "touch") return;
    const { p, z } = this.at(e);
    if (p !== this.hov || z !== this.zone) { this.hov = p; this.zone = z; this.draw(); this.cv.style.cursor = p || z ? "pointer" : ""; }
    this.hooks.tip(p ?? (this.gathered ? z : null), e.clientX, e.clientY);
  }
  leave() { this.hooks.tip(null, 0, 0); if (this.hov || this.zone) { this.hov = this.zone = null; if (!this.anim) this.draw(); } }
  click(e: { clientX: number; clientY: number }) { if (this.anim) return; const { p, z } = this.at(e); if (p) this.open(p); else if (z) this.hooks.enter(z); }
  private open(p: Shape) { const c = p.cur!, r = this.cv.getBoundingClientRect(); this.hooks.open(p.s, new DOMRect(r.left + c.x, r.top + c.y, c.w, c.h), `rgb(${p.to.col})`); }
  // Arrow keys walk the days, weeks or sessions; Enter opens one.
  key(e: { key: string; preventDefault: () => void }) {
    const step = ({ ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 } as Record<string, number>)[e.key], r = this.cv.getBoundingClientRect();
    if (e.key === "Enter") { if (this.gathered && this.zone) this.hooks.enter(this.zone); else if (this.hov) this.open(this.hov); return; }
    if (!step) return;
    e.preventDefault();
    if (this.gathered) {
      const i = this.zone ? this.zones.indexOf(this.zone) : -1, by = this.mode === "cal" && /Up|Down/.test(e.key) ? 7 : 1;
      this.zone = this.zones[i < 0 ? this.zones.length - 1 : clamp(i + step * by, 0, this.zones.length - 1)]; this.draw();
      return this.hooks.tip(this.zone, r.left + this.zone.x + this.zone.w, r.top + this.zone.y);
    }
    const list = this.shapes.filter((p) => !p.out); if (!list.length) return;
    this.hov = list[(list.indexOf(this.hov!) + step + list.length) % list.length]; this.draw();
    const c = this.hov.cur!; this.hooks.tip(this.hov, r.left + c.x + c.w, r.top + c.y);
  }
}
