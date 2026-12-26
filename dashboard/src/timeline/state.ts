// The timeline look's address: /new, then the page, with the window, the arrangement and what is selected as the query.
// Days, projects, models and levels are kept by name, as in the other look.
export const LOOK = "/new";
export const QUESTIONS = ["compact", "rest", "effort", "money", "models", "subagents", "tools"] as const;
export type Question = (typeof QUESTIONS)[number];

export type Place = {
  view: string; // time, session, questions, one of QUESTIONS, or a view the host package adds
  id: string; at: number; // the session and the request it is read at; -1 for its most expensive turn
  range: "7" | "30" | "all" | ""; from: string; to: string; // "" when from–to is a window of its own
  day: string; // one day opened from the window
  arrange: "when" | "what"; by: "project" | "model" | "effort";
  project: string; model: string; effort: string;
};
export const HOME: Place = { view: "time", id: "", at: -1, range: "7", from: "", to: "", day: "", arrange: "when", by: "project", project: "", model: "", effort: "" };

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const day = (v: string | null) => (v && DAY.test(v) ? v : "");
const oneOf = <T extends string>(list: readonly T[], v: string | null, or: T): T => (list.includes(v as T) ? (v as T) : or);

export function readPlace(pathname: string, search: string, extra: readonly string[] = []): Place {
  const p = new URLSearchParams(search), [, , view = "", id = ""] = pathname.split("/");
  const from = day(p.get("from")), to = day(p.get("to")), own = !!from && !!to && from <= to, at = Number(p.get("at") ?? -1);
  return {
    view: view === "session" ? (id ? "session" : "time") : oneOf(["questions", ...QUESTIONS, ...extra], view, "time"),
    id: view === "session" ? decodeURIComponent(id) : "", at: Number.isInteger(at) ? at : -1,
    range: own ? "" : oneOf(["7", "30", "all"], p.get("range"), "7"), from: own ? from : "", to: own ? to : "",
    day: day(p.get("day")), arrange: oneOf(["when", "what"], p.get("arrange"), "when"), by: oneOf(["project", "model", "effort"], p.get("by"), "project"),
    project: p.get("project") ?? "", model: p.get("model") ?? "", effort: p.get("effort") ?? "",
  };
}

export function placeUrl(s: Place): string {
  const p = new URLSearchParams();
  if (!s.range) { p.set("from", s.from); p.set("to", s.to); } else if (s.range !== HOME.range) p.set("range", s.range);
  for (const k of ["day", "project", "model", "effort"] as const) if (s[k]) p.set(k, s[k]);
  if (s.arrange !== HOME.arrange) p.set("arrange", s.arrange);
  if (s.by !== HOME.by) p.set("by", s.by);
  if (s.view === "session" && s.at >= 0) p.set("at", String(s.at));
  const q = p.toString();
  return LOOK + (s.view === "time" ? "" : `/${s.view}`) + (s.view === "session" ? `/${encodeURIComponent(s.id)}` : "") + (q ? `?${q}` : "");
}
