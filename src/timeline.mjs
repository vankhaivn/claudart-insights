// Rows of the timeline look: when each session was at work, the breaks the owner took, and what compacting at other
// levels would have cost; then one day's output and one session in detail, each read only when it is opened.
import { PARTS, contextOf, replay, rereadOf } from "./context.mjs";
import { withDb } from "./dashboard.mjs";
import { loadRows, modelName } from "./usage.mjs";


const round = (n, d = 6) => Math.round(n * 10 ** d) / 10 ** d;
const SPLIT = 30; // minutes without a request that end a stretch of work
const REST = 5; // minutes from which a pause between two requests is a break
export const BEAT = 4; // minutes of one step of a day's waves
export const LEVELS = [...Array.from({ length: 16 }, (_, i) => 150e3 + i * 50e3), 967e3];
const WINDOW = 30; // days the compaction question looks back

// Minutes into the day of an instant, in the configured time zone. Zones differ from UTC by whole minutes, so the
// minutes and seconds inside the hour come from the instant and a cached offset.
function dayClock(timeZone) {
  const fmt = new Intl.DateTimeFormat("en-GB", { timeZone, hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
  const offsets = new Map();
  return (iso) => {
    const t = Date.parse(iso), quarter = Math.floor(t / 900e3);
    let off = offsets.get(quarter);
    if (off === undefined) {
      const [h, m] = fmt.format(new Date(quarter * 900e3)).split(":").map(Number);
      offsets.set(quarter, (off = h * 60 + m - quarter * 15));
    }
    return (((t / 60e3 + off) % 1440) + 1440) % 1440;
  };
}
const byTime = (a, b) => Date.parse(a.ts) - Date.parse(b.ts) || a.line - b.line;
const bySession = (rows) => {
  const out = rows.sessions.map(() => []);
  for (const r of rows.requests) if (r.s !== undefined) out[r.s].push(r);
  for (const list of out) list.sort(byTime);
  return out;
};

export function timelineData(db, config, now = new Date()) {
  const rows = loadRows(db, config, now), minute = dayClock(config.timeZone);
  // Each stretch: session, day, start minute, length in minutes. A pause of half an hour or midnight ends one.
  const stretches = [];
  const at = bySession(rows);
  rows.sessions.forEach((s, i) => {
    let cur = null;
    for (const r of at[i]) {
      const t = Date.parse(r.ts) / 60e3;
      if (cur && cur.day === r.day && t - cur.last <= SPLIT) cur.last = t;
      else { if (cur) stretches.push([i, cur.day, round(cur.start, 1), round(cur.last - cur.first, 1)]); cur = { day: r.day, start: minute(r.ts), first: t, last: t }; }
    }
    if (cur) stretches.push([i, cur.day, round(cur.start, 1), round(cur.last - cur.first, 1)]);
    else stretches.push([i, s.day, s.hour * 60 + s.min, 0]); // a cost with no request in the transcript
  });

  // Each break on a main thread: session, day of the return, the request it returned with, minutes, what the return cost
  // beyond reading the context from the cache.
  const rests = [];
  let long = 0, writes = 0;
  for (const { s, reqs } of rows.replays.mains) reqs.forEach((r, k) => {
    if (r.cache_write) { writes++; if (r.cache_write_1h > 0) long++; }
    const gap = k ? (Date.parse(r.ts) - Date.parse(reqs[k - 1].ts)) / 60e3 : 0;
    if (gap >= REST) rests.push([s, r.day, k, round(gap, 1), r.rebuild === "idle" ? round(r.rebuild_extra ?? 0) : 0]);
  });

  return { stretches, rests, life: long * 2 >= writes ? 60 : 5, now: round(minute(now.toISOString()), 1), split: SPLIT, compact: levelCosts(rows), levels: LEVELS, days: WINDOW };
}

// Per model, over the last days: at each level and then as it is now, [compactions, reading, compacting, rebuilds after
// a break], the session with the most context to replay, and how many automatic compactions stand behind it.
function levelCosts(rows) {
  const { mains, prices, constants, levelOf } = rows.replays;
  const from = new Date(Date.parse(`${rows.today}T00:00:00Z`) - (WINDOW - 1) * 864e5).toISOString().slice(0, 10);
  const reread = rereadOf(mains), out = new Map();
  for (const m of mains) {
    if (!m.reqs.some((r) => r.day >= from)) continue;
    const cost = replay(m.reqs, m.all, prices, constants, levelOf, LEVELS, reread), grown = new Map();
    m.reqs.forEach((r, k) => {
      if (r.day < from) return;
      const o = out.get(r.family) ?? out.set(r.family, { v: new Array((LEVELS.length + 1) * PARTS).fill(0), hero: -1, most: 0, seen: 0 }).get(r.family);
      cost.get(r).forEach((x, j) => { o.v[j] += x; });
      if (k) grown.set(r.family, (grown.get(r.family) ?? 0) + Math.max(0, contextOf(r) - contextOf(m.reqs[k - 1])));
    });
    for (const [family, g] of grown) { const o = out.get(family); if (g > o.most) { o.most = g; o.hero = m.s; } }
    for (const t of m.compactions) {
      const r = m.reqs.findLast((x) => Date.parse(x.ts) <= t);
      if (r && r.day >= from) out.get(r.family).seen++;
    }
  }
  return [...out].filter(([family]) => levelOf(family)).map(([family, o]) => {
    // The path of one long session: what the context grew by at each request.
    const reqs = mains.find((m) => m.s === o.hero)?.reqs ?? [], every = Math.max(1, Math.ceil(reqs.length / 600)), grow = [];
    reqs.forEach((r, k) => { const g = k ? contextOf(r) - contextOf(reqs[k - 1]) : contextOf(r); if (k % every === 0) grow.push(0); grow[grow.length - 1] += Math.max(0, g); });
    return { model: rows.models[rows.families.indexOf(family)], fires: levelOf(family), seen: o.seen, v: o.v.map((x) => round(x, 4)), hero: o.hero, grow: grow.map(Math.round), restart: Math.round(constants(family).restart + reread(family)) };
  });
}

// One day's output per session in steps of BEAT minutes, subagents included: { session id: [step, tokens, ...] }.
export function dayData(db, config, day) {
  const minute = dayClock(config.timeZone), out = {};
  for (const r of db.prepare("SELECT session_id s, ts, output o FROM requests WHERE day = ?").all(day)) {
    const k = Math.floor(minute(r.ts) / BEAT), list = (out[r.s.slice(0, 8)] ??= {});
    list[k] = (list[k] ?? 0) + r.o;
  }
  return out;
}

const TEXT = 700; // characters shown of one message

// One session: its main thread request by request, its subagents, and what the owner typed at each turn.
export function sessionData(db, config, id) {
  const found = db.prepare("SELECT id FROM sessions WHERE substr(id, 1, 8) = ?").all(String(id ?? "").slice(0, 8));
  if (!found.length) return null;
  const full = found[0].id, rows = loadRows(db, config, new Date(), { only: full });
  const list = bySession(rows)[0] ?? [], main = list.filter((r) => !r.is_sub);
  if (!list.length) return { reqs: [], subs: [], says: [] };
  const t0 = Date.parse(list[0].ts), min = (iso) => round((Date.parse(iso) - t0) / 60e3, 2);
  const says = db.prepare("SELECT ts, text FROM owner_messages WHERE session_id = ? AND ts IS NOT NULL ORDER BY ts, line").all(full);
  const comps = db.prepare("SELECT ts, pre_tokens pre FROM compactions WHERE session_id = ? AND ts IS NOT NULL AND coalesce(agent_id, '') = '' ORDER BY ts").all(full);
  // A turn is what the owner typed before a request, up to the next request that follows something new.
  const turns = [];
  let n = 0, c = 0;
  const reqs = main.map((r) => {
    const at = Date.parse(r.ts), fresh = [];
    while (n < says.length && Date.parse(says[n].ts) <= at) fresh.push(says[n++].text ?? "");
    if (fresh.length || !turns.length) turns.push(fresh.join("\n").trim().slice(0, TEXT));
    let from = 0;
    while (c < comps.length && Date.parse(comps[c].ts) <= at) from = comps[c++].pre ?? 1;
    return [min(r.ts), contextOf(r), r.output, round(r.c), turns.length - 1, r.rebuild === "idle" ? round(r.rebuild_extra ?? 0) : 0, from];
  });
  const agents = new Map(), types = new Map(db.prepare("SELECT agent_id, type FROM subagents WHERE session_id = ?").all(full).map((a) => [a.agent_id, a.type]));
  for (const r of list) if (r.is_sub) (agents.get(r.agent_id) ?? agents.set(r.agent_id, []).get(r.agent_id)).push(r);
  const subs = [...agents].map(([agent, rs]) => [min(rs[0].ts), round(min(rs.at(-1).ts) - min(rs[0].ts), 2), types.get(agent) ?? "", modelName(rs[0].family), round(rs.reduce((s, r) => s + r.c, 0))]).sort((a, b) => a[0] - b[0]);
  return { start: round(dayClock(config.timeZone)(list[0].ts), 1), reqs, subs, says: turns };
}

export const buildTimeline = (config) => withDb(config, (db) => timelineData(db, config));
export const buildDay = (config, query) => withDb(config, (db) => dayData(db, config, query.get("day") ?? ""));
export const buildSession = (config, query) => withDb(config, (db) => sessionData(db, config, query.get("id")));
