// The figures behind each question, over the last 30 days whatever the timeline shows, so the list and the pages agree.
import { behavior, costParts, skillUses, toolCalls, totals, type Fact } from "../model.ts";
import { sum } from "./draw.ts";
import { costOf, type Levels, type World } from "./world.ts";

const NEAR = 1.03; // a level within 3% of the cheapest costs about the same
const SEEN = 10; // automatic compactions a model needs before it gets advice
const TURNS = 20; // owner turns a level needs before its cost is shown
export const recent = (W: World) => W.facts.filter((f) => f.d >= W.last30);

// What a level costs a model: reading, compacting and rereading after breaks, with how often it compacts.
export const levelCost = (m: Levels, j: number) => { const [n, read, compact, idle] = m.v.slice(j * 4, j * 4 + 4); return { n, read, compact, idle, all: read + compact + idle }; };
export type Advice = { m: Levels; at: number; keep: boolean; now: ReturnType<typeof levelCost>; save: number; stops: number[]; current: number };
// The highest level that costs about the least, so compactions stay few; the level in use stays when it is one of those.
export function advise(levels: number[], m: Levels): Advice {
  const cost = levels.map((_, j) => levelCost(m, j)), now = levelCost(m, levels.length), least = Math.min(...cost.map((c) => c.all), now.all), keep = now.all <= least * NEAR;
  const current = levels.reduce((b, v, j) => (Math.abs(v - m.fires) < Math.abs(levels[b] - m.fires) ? j : b), 0), best = cost.findLastIndex((c) => c.all <= least * NEAR);
  const at = keep || best < 0 ? current : best;
  return { m, at, keep: keep || at === current, now, save: now.all - cost[at].all, stops: levels, current };
}
export const advices = (W: World) => W.T.compact.filter((m) => m.seen >= SEEN).map((m) => advise(W.T.levels, m)).sort((a, b) => b.now.all - a.now.all);

export type Rest = { s: number; request: number; gap: number; extra: number };
export function restsOf(W: World) {
  const all: Rest[] = W.T.rests.filter((r) => r[1] >= W.last30).map(([s, , request, gap, extra]) => ({ s, request, gap, extra })), cold = all.filter((r) => r.extra > 0), total = sum(cold.map((r) => r.extra));
  return { all, cold, long: all.filter((r) => r.gap > W.T.life).length, total, each: cold.length ? total / cold.length : 0 };
}

// Main-thread cost per owner turn at each effort level; a model needs two levels to compare.
export type Step = { e: number; turns: number; c: number };
export function effortSteps(W: World) {
  const F = recent(W).filter((f) => !f.sub);
  const rows = W.M.models.map((name, m) => {
    const steps: Step[] = W.M.levels.filter((e) => e < 5).map((e) => { const x = F.filter((f) => f.m === m && f.e === e), turns = sum(x.map((f) => f.ot)); return { e, turns, c: turns ? costOf(x) / turns : 0 }; }).filter((x) => x.turns >= TURNS && x.c > 0);
    // Medium is the baseline, or the lowest level there is without it.
    return { m, name, steps, base: steps.find((x) => x.e === 1) ?? steps[0] };
  }).filter((r) => r.steps.length > 1).sort((a, b) => sum(b.steps.map((x) => x.turns)) - sum(a.steps.map((x) => x.turns)));
  // The headline: the model whose cost rises most from its baseline to high, or to its next level without one.
  const jumps = rows.map((r) => ({ r, to: r.steps.find((x) => x.e === 2 && x !== r.base) ?? r.steps[r.steps.indexOf(r.base) + 1] })).filter((x) => x.to).map((x) => ({ ...x, k: x.to.c / x.r.base.c })).sort((a, b) => b.k - a.k);
  return { rows, jump: jumps[0] ?? null };
}

export function moneyOf(W: World) {
  const F = recent(W), M = W.M, of = (x: Fact[]) => { const t = totals(M, x); return { c: t.c, parts: costParts(t.c, t.k) }; };
  const all = of(F), models = M.models.map((name, m) => ({ m, name, ...of(F.filter((f) => f.m === m)) })).filter((r) => r.c >= all.c * 0.005).sort((a, b) => b.c - a.c);
  const n = M.edges.length + 1, size = Array.from({ length: n }, () => ({ c: 0, q: 0 }));
  for (const x of M.context) if (x.d >= W.last30) for (let k = 0; k < n; k++) { size[k].c += x.b[k]; size[k].q += x.n[k]; }
  return { all, models, size, saved: sum(F.map((f) => f.sv)) };
}

export type Measure = "turn" | "perM" | "steps" | "out" | "fail" | "tps";
export function modelsOf(W: World) {
  const F = recent(W), turn = new Map<number, number>();
  const rows = behavior(W.M, F).filter((b) => b.q >= TURNS).map((b) => {
    const x = F.filter((f) => f.m === b.m), tokens = sum(x.map((f) => f.i + f.o + f.cr + f.cw)), main = costOf(x.filter((f) => !f.sub));
    if (b.turns >= TURNS) turn.set(b.m, main / b.turns);
    return { m: b.m, name: W.M.models[b.m], v: { turn: turn.get(b.m) ?? null, perM: tokens ? (costOf(x) / tokens) * 1e6 : null, steps: b.steps, out: b.out, fail: b.fail, tps: b.tps } as Record<Measure, number | null> };
  });
  return { rows, top: [...turn].sort((a, b) => b[1] - a[1])[0] ?? null };
}

export function subagentsOf(W: World) {
  const M = W.M, F = recent(W), SF = F.filter((f) => f.sub), sess = new Set(SF.map((f) => f.s)), list = M.subagents.filter((a) => sess.has(a.s) && a.m >= 0), known = list.filter((a) => a.parent >= 0);
  const types = M.types.map((name, k) => { const x = list.filter((a) => a.type === k), by = M.models.map((_, m) => sum(x.filter((a) => a.m === m).map((a) => a.o))); return { name, n: x.length, by, o: sum(by) }; }).filter((r) => r.n).sort((a, b) => b.o - a.o);
  const efforts = M.levels.map((e) => ({ e, q: sum(SF.filter((f) => f.e === e).map((f) => f.q)) })).filter((x) => x.q);
  const cost = costOf(SF), all = costOf(F);
  return { cost, share: all ? cost / all : 0, n: list.length, types, moved: known.length ? known.filter((a) => a.m !== a.parent).length / known.length : null, efforts };
}

export function toolsOf(W: World) {
  const ids = [...new Set(recent(W).map((f) => f.s))], tools = toolCalls(W.M, ids).map(([name, [n, e]]) => ({ name, n, e })), fails = sum(tools.map((t) => t.e));
  const worst = tools.reduce<(typeof tools)[number] | null>((a, b) => (b.e > (a?.e ?? 0) ? b : a), null);
  return { tools, fails, worst, skills: skillUses(W.M, ids).map((s) => ({ ...s, n: s.command + s.agent })).sort((a, b) => b.n - a.n) };
}
