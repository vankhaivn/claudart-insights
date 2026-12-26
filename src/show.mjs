import { join } from "node:path";
import { archivePath, readLine } from "./archive.mjs";
import { readDb } from "./db.mjs";

// The archived transcript of a session, or of one of its subagents, by an id or an unambiguous prefix.
// A session that moves to another folder leaves a copy in each; every line of the older ones is in the longest.
export function findTranscript(db, prefix, agent = null) {
  const rows = db
    .prepare(`SELECT session_id id, provider, path FROM files WHERE session_id LIKE ? AND ${agent ? "kind = 'sub' AND agent_id = ?" : "kind = 'main'"} ORDER BY lines DESC, live DESC`)
    .all(...[`${prefix}%`, agent].filter(Boolean));
  if (rows.length === 0) throw new Error(`no archived transcript matches ${prefix}${agent ? `/${agent}` : ""}`);
  const sessions = new Set(rows.map((r) => r.id)).size;
  if (sessions > 1) throw new Error(`${prefix} matches ${sessions} sessions; give more of the id`);
  return rows[0];
}

// <session>[/<agent-id>]:<line>, where <session> is an id or an unambiguous prefix.
export async function show(config, ref) {
  const m = ref?.match(/^([0-9a-f-]+)(?:\/([\w-]+))?:(\d+)$/);
  if (!m) throw new Error(`expected <session>:<line> or <session>/<agent-id>:<line>, got ${ref ?? "nothing"}`);
  const [, prefix, agent, line] = m;
  const db = readDb(config.database);
  let file;
  try {
    file = findTranscript(db, prefix, agent);
  } finally {
    db.close();
  }
  const text = await readLine(archivePath(join(config.archive, file.provider), file.path), Number(line));
  if (text === null) throw new Error(`${ref}: the archive has no line ${line}`);
  return text;
}
