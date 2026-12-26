// Finding a session by its name or project, typed with or without accents.
import { useEffect, useMemo, useRef, useState } from "react";
import { useLook } from "./context.ts";
import { projectColor } from "./draw.ts";

const plain = (t: string) => t.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/g, "d");
const SHOWN = 40;

export function Find({ close, open }: { close: () => void; open: (s: number) => void }) {
  const { W, P, f, L } = useLook(), M = W.M, dlg = useRef<HTMLDialogElement>(null), box = useRef<HTMLDivElement>(null);
  const [q, setQ] = useState(""), [k, setK] = useState(0);
  useEffect(() => { dlg.current!.showModal(); }, []);
  const index = useMemo(() => M.sessions.map((s, i) => ({ i, at: s.day + String(s.hour * 60 + s.min).padStart(4, "0"), key: plain(`${s.title} ${M.projects[s.p]}`) })).sort((a, b) => (a.at < b.at ? 1 : -1)), [M]);
  const hits = useMemo(() => { const w = plain(q.trim()).split(/\s+/).filter(Boolean); return index.filter((x) => w.every((o) => x.key.includes(o))).slice(0, SHOWN); }, [q, index]);
  const pick = (i: number) => { if (hits[i]) open(hits[i].i); };
  const step = (d: number) => { const n = (k + d + hits.length) % hits.length; setK(n); box.current!.children[n]?.scrollIntoView({ block: "nearest" }); };
  return <dialog ref={dlg} aria-label={L.find} onClose={close} onClick={(e) => { if (e.target === dlg.current) dlg.current!.close(); }}>
    <div className="sbox"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5" /><path d="M15.5 15.5L21 21" /></svg>
      <input autoFocus value={q} placeholder={L.findHint} autoComplete="off" spellCheck={false} role="combobox" aria-expanded aria-controls="hits" onChange={(e) => { setQ(e.target.value); setK(0); }}
        onKeyDown={(e) => { if ((e.key === "ArrowDown" || e.key === "ArrowUp") && hits.length) { e.preventDefault(); step(e.key === "ArrowDown" ? 1 : -1); } else if (e.key === "Enter") pick(k); }} /></div>
    <div className="hits" id="hits" role="listbox" ref={box}>
      {hits.length ? hits.map((h, i) => { const s = M.sessions[h.i]; return <button key={h.i} role="option" tabIndex={-1} aria-selected={i === k} onClick={() => pick(i)} onPointerMove={() => { if (i !== k) setK(i); }}><i style={{ background: projectColor(P, M, s.p) }} /><b>{s.title || L.untitled}</b><span>{M.projects[s.p]}, {f.startText(s)}</span><em>{f.usd(W.sessionCost[h.i])}</em></button>; }) : <p>{L.noHit}</p>}
    </div>
  </dialog>;
}
