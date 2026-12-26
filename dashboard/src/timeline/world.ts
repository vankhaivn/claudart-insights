// What the timeline draws, from both APIs: days as numbers from the first one, each fact on its day, and the stretches of
// work of each session.
import { dayAdd, days, type Fact, type Model } from "../model.ts";

// A replay per model: at each level and then as it is now, [compactions, reading, compacting, rereading after a break];
// seen counts the automatic compactions behind it, hero is a long session and grow what its context grew by.
export type Levels = { model: string; fires: number; seen: number; v: number[]; hero: number; grow: number[]; restart: number };
export type TimelineRows = {
  stretches: [s: number, day: string, start: number, minutes: number][];
  rests: [s: number, day: string, request: number, minutes: number, extra: number][];
  life: number; now: number; levels: number[]; days: number; compact: Levels[];
};
export type Detail = {
  start: number; says: string[];
  reqs: [t: number, context: number, out: number, cost: number, turn: number, cold: number, compactedFrom: number][];
  subs: [t: number, minutes: number, type: string, model: string, cost: number][];
};
export type DayRows = Record<string, Record<string, number>>;

export type Stretch = { s: number; d: number; a: number; n: number };
export type Dated = Fact & { di: number };
export type By = "project" | "model" | "effort";
export type Pick = { project: number; model: number; effort: number };
export type World = ReturnType<typeof buildWorld>;

export function buildWorld(M: Model, T: TimelineRows) {
  const list = days(M.first, M.today), at = new Map(list.map((d, i) => [d, i])), N = list.length;
  const facts: Dated[] = M.facts.filter((f) => at.has(f.d)).map((f) => ({ ...f, di: at.get(f.d)! }));
  const dayCost = new Array<number>(N).fill(0), sessionCost = new Array<number>(M.sessions.length).fill(0);
  for (const f of facts) { dayCost[f.di] += f.c; sessionCost[f.s] += f.c; }
  const stretches: Stretch[] = T.stretches.filter((x) => at.has(x[1])).map(([s, d, a, n]) => ({ s, d: at.get(d)!, a, n }));
  // Time at work per session: its stretches, without the pauses between them.
  const work = new Array<number>(M.sessions.length).fill(0);
  for (const x of stretches) work[x.s] += x.n;
  return { M, T, N, days: list, at, facts, dayCost, sessionCost, stretches, work, last30: dayAdd(M.today, -29) };
}

export const keyOf = (W: World, by: By, f: Fact) => (by === "project" ? W.M.sessions[f.s].p : by === "model" ? f.m : f.e);
export const fits = (W: World, p: Pick, f: Fact) => (p.project < 0 || W.M.sessions[f.s].p === p.project) && (p.model < 0 || f.m === p.model) && (p.effort < 0 || f.e === p.effort);

// The cost of a window in cells: one per session and per value of each grouping, apart where part of it is selected.
export type Cell = { id: string; s: number; k: number; k2: number; on: boolean; v: number };
export function cells(W: World, F: Dated[], by: By, pick: Pick, nested = false): Cell[] {
  const out = new Map<string, Cell>();
  for (const f of F) {
    const k = nested ? f.m : keyOf(W, by, f), k2 = nested ? f.e : -1, on = fits(W, pick, f), id = `${f.s}|${k}|${k2}|${on}`;
    const c = out.get(id);
    if (c) c.v += f.c; else out.set(id, { id, s: f.s, k, k2, on, v: f.c });
  }
  return [...out.values()].filter((c) => c.v > 0).sort((a, b) => b.v - a.v);
}
export const costOf = (F: Fact[]) => F.reduce((n, f) => n + f.c, 0);
export const countOf = (F: Fact[]) => new Set(F.map((f) => f.s)).size;
export function groupCells(list: Cell[], key: (c: Cell) => number) {
  const by = new Map<number, Cell[]>();
  for (const c of list) (by.get(key(c)) ?? by.set(key(c), []).get(key(c))!).push(c);
  return [...by].map(([k, cs]) => ({ k, cells: cs, v: cs.reduce((n, c) => n + c.v, 0) })).sort((a, b) => b.v - a.v);
}
