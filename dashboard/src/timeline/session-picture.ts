// One session on a canvas: its context as a hill that falls at each compaction, what each stretch cost hanging under it,
// and its subagents below. Long breaks shrink to a slit, so the work keeps the width.
import type { Fmt } from "../format.ts";
import { SMALL, box, clamp, fit, font, lerp, rgb, sum, type Palette } from "./draw.ts";
import type { Words } from "./strings.ts";
import type { Detail } from "./world.ts";

const PAUSE = 20; // minutes from which a break is drawn as a slit
export type Geo = ReturnType<typeof geometry>;

export function geometry(D: Detail, w: number, h: number) {
  const q = D.reqs.map(([t, ctx, out, c, turn, cold, from]) => ({ t, ctx, out, c, turn, cold, from })), small = innerWidth < SMALL, l = small ? 48 : 62, rt = small ? 16 : 32;
  let u = 0;
  const xs: number[] = [], breaks: { i: number; gap: number; u0: number; u1: number }[] = [], slit = Math.max(4, sum(q.map((x, i) => (i ? Math.min(x.t - q[i - 1].t, 4) : 0))) * (small ? 0.035 : 0.015));
  q.forEach((x, i) => { const gap = i ? x.t - q[i - 1].t : 0; if (gap > PAUSE) breaks.push({ i, gap, u0: u, u1: (u += slit) }); else u += Math.min(gap, 4); xs.push(u); });
  const U = Math.max(u, 1) + 0.6, X = (v: number) => l + (v / U) * (w - l - rt), has = D.subs.length > 0;
  const top = 30, base = Math.round(h * (has ? 0.6 : 0.68)), cost0 = base + 26, cost1 = Math.round(h * (has ? 0.8 : 0.96)), sub0 = cost1 + 12;
  const ymax = Math.max(Math.max(...q.map((x) => x.ctx)) * 1.08, 120e3), Y = (v: number) => base - (v / ymax) * (base - top);
  // Where a moment falls between the requests around it.
  const when = (t: number) => { const i = q.findIndex((x) => x.t > t); if (i < 0) return X(xs.at(-1)! + 0.5); if (!i) return X(xs[0]); const a = q[i - 1], b = q[i]; return X(lerp(xs[i - 1], xs[i], (t - a.t) / (b.t - a.t || 1))); };
  const turnAt = (t: number) => { let k = 0; for (const x of q) if (x.t <= t) k = x.turn; return k; };
  const lanes: number[] = [];
  const subs = D.subs.map(([t, d, type, model, c]) => {
    const x0 = when(t), x1 = Math.max(x0 + 5, when(t + d)); let k = lanes.findIndex((e) => e < x0 - 2);
    if (k < 0) { k = lanes.length; lanes.push(0); }
    lanes[k] = x1;
    return { t, d, type, model, c, x0, x1, lane: k, turn: turnAt(t) };
  });
  const turns = D.says.map((_, k) => { const f = q.findIndex((x) => x.turn === k); let e = q.length - 1; while (e > 0 && q[e].turn !== k) e--; return { f, e, c: sum(q.filter((x) => x.turn === k).map((x) => x.c)) + sum(subs.filter((b) => b.turn === k).map((b) => b.c)) }; });
  let run = 0;
  const spent = q.map((x) => { run += x.c; return run + sum(subs.filter((b) => b.t <= x.t).map((b) => b.c)); });
  return { q, w, h, l, rt, small, X, Y, xs, breaks, top, base, cost0, cost1, sub0, ymax, turns, subs, lanes: lanes.length, spent };
}

export function drawSession(cv: HTMLCanvasElement, o: Geo, at: number, grown: number, color: string, P: Palette, f: Fmt, L: Words) {
  const { q, X, Y, xs, breaks, base, top, cost0, cost1, sub0, ymax, turns, l, rt, lanes, small, subs } = o, [g, w, h] = fit(cv), c = rgb(color), cur = q[at], kt = cur.turn, T = turns[kt];
  font(g, 12); g.textBaseline = "middle"; g.textAlign = "right";
  const step = ymax > 600e3 ? 200e3 : ymax > 260e3 ? 100e3 : 50e3;
  for (let v = step; v < ymax * 0.99; v += step) { g.fillStyle = P.hair; g.fillRect(l, Y(v), w - l - rt, 1); g.fillStyle = P.muted; g.fillText(f.cmp(v), l - 9, Y(v)); }
  g.save(); g.beginPath(); g.rect(0, 0, lerp(l, w - rt + 2, grown), h); g.clip();
  const x0 = X(xs[T.f]) - 2, x1 = Math.max(x0 + 4, T.e + 1 < q.length ? X(xs[T.e]) + 3 : X(xs[T.e] + 0.5));
  // The hill: cut at long breaks, a sheer drop at a compaction, solid over the turn being read.
  const cuts = new Set(breaks.map((b) => b.i)), grad = g.createLinearGradient(0, top, 0, base); grad.addColorStop(0, `rgba(${c},.72)`); grad.addColorStop(1, `rgba(${c},.26)`);
  for (let i = 0; i < q.length;) {
    let j = i; while (j + 1 < q.length && !cuts.has(j + 1)) j++;
    g.beginPath(); g.moveTo(X(xs[i]), base);
    for (let k = i; k <= j; k++) { if (q[k].from && k > i) g.lineTo(X(xs[k]), Y(q[k - 1].ctx)); g.lineTo(X(xs[k]), Y(q[k].ctx)); }
    const xe = X(xs[j] + (j === q.length - 1 ? 0.5 : 0.35)); g.lineTo(xe, Y(q[j].ctx)); g.lineTo(xe, base); g.closePath();
    g.fillStyle = grad; g.fill(); g.save(); g.clip(); g.fillStyle = color; g.fillRect(x0, 0, x1 - x0, base); g.restore();
    i = j + 1;
  }
  g.textAlign = "center"; font(g, 12);
  for (const b of breaks) {
    const a = X(b.u0), z = X(b.u1), m = (a + z) / 2; g.fillStyle = P.muted;
    for (let k = -1; k <= 1; k++) { g.beginPath(); g.arc(m + k * 5, base - 5, 1.4, 0, 7); g.fill(); }
    if (z - a > 14) { g.save(); g.translate(m, base - 16); g.rotate(-Math.PI / 2); g.textAlign = "left"; g.fillText(L.rest(f.dur(b.gap)), 0, 0); g.restore(); g.textAlign = "center"; }
  }
  let last = -99; font(g, 12, 600); g.textAlign = "left"; g.fillStyle = P.ink2;
  q.forEach((x, i) => { if (!x.from) return; const X0 = X(xs[i]), t = L.compactedTo(f.cmp(x.ctx)), tw = g.measureText(t).width, lx = X0 + tw + 8 > w - rt ? X0 - tw : X0 + 2; if (lx > last + 12) { g.fillText(t, lx, Math.max(9, Y(i ? q[i - 1].ctx : x.ctx) - 12)); last = lx + tw; } });
  turns.forEach((t, k) => { if (t.f < 0) return; g.fillStyle = k === kt ? P.ink : P.muted; g.beginPath(); g.arc(X(xs[t.f]) + 1, base + 13, k === kt ? 5 : 2.6, 0, 7); g.fill(); });
  // Cost per slice of the width, subagents spread over their time.
  const bw = small ? 4 : 5, n = Math.ceil((w - l - rt) / bw), bins = new Float64Array(n + 1), slot = (x: number) => clamp(Math.floor((x - l) / bw), 0, n);
  let cold = { b: -1, c: 0 };
  q.forEach((x, k) => { const b = slot(X(xs[k])); bins[b] += x.c; if (x.cold > cold.c) cold = { b, c: x.cold }; });
  for (const b of subs) { const a = slot(b.x0), z = Math.max(a, slot(b.x1)); for (let k = a; k <= z; k++) bins[k] += b.c / (z - a + 1); }
  const mx = Math.max(...bins) || 1, ch = cost1 - cost0 - 4;
  for (let b = 0; b <= n; b++) if (bins[b]) { const x = l + b * bw; g.fillStyle = x >= x0 - bw && x <= x1 ? P.ink : P.muted; box(g, x, cost0, bw - 1.5, Math.max(1.5, (bins[b] / mx) * ch), 1.5); g.fill(); }
  if (cold.b >= 0 && bins[cold.b] > mx * 0.35) { const x = l + cold.b * bw, y = cost0 + (bins[cold.b] / mx) * ch, right = x + 230 > w - rt; font(g, 12, 600); g.fillStyle = P.ink2; g.textAlign = right ? "right" : "left"; g.fillText(L.cold(f.usd(cold.c)), right ? x - 7 : x + bw + 6, y - 7); }
  if (lanes) { const lh = Math.min(9, (h - sub0 - 4) / lanes); for (const b of subs) { g.fillStyle = b.turn === kt ? color : `rgba(${c},.55)`; box(g, b.x0, sub0 + b.lane * lh, b.x1 - b.x0, Math.max(1.5, lh - 2.5), 3); g.fill(); } }
  const px = X(xs[at]); g.fillStyle = P.ink; g.fillRect(px - 0.75, top - 14, 1.5, cost1 - top + 14); g.beginPath(); g.arc(px, Y(cur.ctx), 6.5, 0, 7); g.fillStyle = P.page; g.fill(); g.beginPath(); g.arc(px, Y(cur.ctx), 4.5, 0, 7); g.fillStyle = P.ink; g.fill();
  g.restore();
  font(g, 12); g.fillStyle = P.muted; g.textAlign = "right"; g.fillText(L.money, l - 9, cost0 + 7); if (lanes && !small) g.fillText(L.agents, l - 9, sub0 + 4);
}
