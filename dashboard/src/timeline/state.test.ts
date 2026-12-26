import assert from "node:assert/strict";
import { test } from "node:test";
import { HOME, placeUrl, readPlace, type Place } from "./state.ts";

const back = (s: Place) => { const u = new URL(placeUrl(s), "http://x"); return readPlace(u.pathname, u.search, ["mine"]); };

test("a place survives its own address, and a broken one falls back to the last week", () => {
  for (const s of [HOME, { ...HOME, range: "", from: "2026-11-01", to: "2026-11-09", day: "2026-11-03", project: "a b&c", effort: "high", by: "effort", arrange: "what" },
    { ...HOME, view: "session", id: "1a2b3c4d", at: 12 }, { ...HOME, view: "rest", range: "all" }, { ...HOME, view: "mine" }] as Place[]) assert.deepEqual(back(s), s);
  assert.deepEqual(readPlace("/new/nowhere", "range=5&from=2026-11-09&to=2026-11-01&at=x&by=size"), HOME);
  assert.equal(readPlace("/new/session", "").view, "time");
});
