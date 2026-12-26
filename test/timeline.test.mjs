import assert from "node:assert/strict";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { loadConfig } from "../src/config.mjs";
import { readDb } from "../src/db.mjs";
import { loadRows, totals } from "../src/usage.mjs";
import { LEVELS, dayData, sessionData, timelineData } from "../src/timeline.mjs";
import { assistant, compaction, sid, user, writeTranscript } from "./fixtures/build.mjs";
import { makeHome } from "./fixtures/home.mjs";

const NOW = new Date("2026-11-02T12:00:00Z");
const long = { ephemeral_1h_input_tokens: 0, ephemeral_5m_input_tokens: 0 };
const usageOf = (read, write, out = 10) => ({ output_tokens: out, cache_read_input_tokens: read, cache_creation_input_tokens: write, cache_creation: { ...long, ephemeral_1h_input_tokens: write } });

// One session: two turns, a break of two hours that let the cache lapse, a compaction, and a subagent.
function open() {
  const home = makeHome({ timeZone: "UTC", prices: fileURLToPath(new URL("../prices.md", import.meta.url)) }), s = sid(1);
  writeTranscript(home.transcripts, "demo", s, [
    user("2026-11-01T01:00:00Z", "first"), assistant("2026-11-01T01:00:10Z", "m1", usageOf(0, 100000, 100)), assistant("2026-11-01T01:05:00Z", "m2", usageOf(100000, 5000, 50)),
    user("2026-11-01T03:05:00Z", "second"), assistant("2026-11-01T03:05:10Z", "m3", usageOf(0, 106000)),
    ...compaction("2026-11-01T03:06:00Z", { pre: 106000, post: 20000 }), assistant("2026-11-01T03:06:30Z", "m4", usageOf(10000, 12000)),
  ]);
  writeTranscript(home.transcripts, "demo", s, [user("2026-11-01T01:01:00Z", "look"), assistant("2026-11-01T01:01:05Z", "a1", { output_tokens: 30 })], { agent: "abc" });
  assert.equal(home.run("scan").code, 0);
  const config = loadConfig(home.config);
  return { s, config, db: readDb(config.database) };
}

test("the timeline has a stretch for each spell of work and says which break cost money", () => {
  const { db, config } = open(), T = timelineData(db, config, NOW);
  assert.deepEqual(T.stretches.map(([s, day, at]) => [s, day, Math.floor(at)]), [[0, "2026-11-01", 60], [0, "2026-11-01", 185]]);
  assert.equal(T.life, 60);
  assert.equal(T.rests.length, 1);
  const [s, day, request, minutes, extra] = T.rests[0];
  assert.deepEqual([s, day, request, Math.round(minutes)], [0, "2026-11-01", 2, 120]);
  assert.ok(extra > 0);
  assert.equal(T.levels, LEVELS);
});

test("one session reads request by request, in the owner's turns, and its costs add up to the session's", () => {
  const { s, db, config } = open(), D = sessionData(db, config, s), rows = loadRows(db, config, NOW);
  assert.deepEqual(D.says, ["first", "second"]);
  assert.deepEqual(D.reqs.map((r) => r[4]), [0, 0, 1, 1]);
  assert.deepEqual(D.reqs.map((r) => r[6]), [0, 0, 0, 106000]);
  assert.equal(D.subs.length, 1);
  const total = [...D.reqs.map((r) => r[3]), ...D.subs.map((a) => a[4])].reduce((a, b) => a + b, 0);
  assert.ok(total > 0 && Math.abs(total - totals(rows, rows.facts).c) < 0.001);
  assert.equal(sessionData(db, config, "ffffffff"), null);
});

test("a day holds each session's output, subagents included", () => {
  const { db, config } = open(), all = (o) => Object.values(o).flatMap((x) => Object.values(x)).reduce((a, b) => a + b, 0);
  assert.equal(all(dayData(db, config, "2026-11-01")), 200);
  assert.deepEqual(dayData(db, config, "2026-11-05"), {});
});

test("a model keeps its place, and so its color, when another writes more than it", () => {
  for (const [opus, sonnet] of [[900, 10], [10, 900]]) {
    const home = makeHome();
    writeTranscript(home.transcripts, "demo", sid(2), [user("2026-11-01T01:00:00Z", "go"), assistant("2026-11-01T01:00:05Z", "s1", { output_tokens: sonnet }, { model: "claude-sonnet-5-6" }), assistant("2026-11-01T01:00:09Z", "o1", { output_tokens: opus })]);
    home.run("scan");
    const config = loadConfig(home.config);
    assert.deepEqual(loadRows(readDb(config.database), config, NOW).models.slice(0, 2), ["Opus", "Sonnet"]);
  }
});
