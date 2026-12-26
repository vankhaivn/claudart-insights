// The questions: a list that already shows each picture and answer, and a page of its own for each.
import { useEffect, useLayoutEffect, useMemo, useRef, type ReactNode } from "react";
import { advices, effortSteps, moneyOf, modelsOf, restsOf, subagentsOf, toolsOf } from "./answers.ts";
import { Compact } from "./Compact.tsx";
import { useLook, useResize } from "./context.ts";
import { effortColor, fit, modelColor, partColor, sum, type G } from "./draw.ts";
import { Effort, Models, Money, Rests, Subagents, Tools } from "./pictures.tsx";
import { Rich } from "./Rich.tsx";
import { QUESTIONS, type Question } from "./state.ts";

export function Picture({ draw }: { draw: (g: G, w: number, h: number) => void }) {
  const cv = useRef<HTMLCanvasElement>(null), host = useRef<HTMLDivElement>(null), run = () => { const [g, w, h] = fit(cv.current!); if (w && h) draw(g, w, h); };
  useLayoutEffect(run); useResize(host, run);
  return <div className="pic" ref={host}><canvas ref={cv} aria-hidden="true" /></div>;
}
type Row = { id: Question; answer: string; note: string; draw: (g: G, w: number, h: number) => void };

export function QuestionList() {
  const { W, P, f, L, go } = useLook();
  const rows = useMemo<Row[]>(() => {
    const bar = (g: G, y: number, h: number, w: number, parts: [number, string][], total: number) => { let x = 0; for (const [v, c] of parts) { const k = (v / (total || 1)) * w; g.fillStyle = c; if (k > 0.5) g.fillRect(x, y, Math.max(1, k - 2), h); x += k; } };
    const A = advices(W), a = A.filter((x) => !x.keep).sort((x, y) => y.save - x.save)[0] ?? A[0], R = restsOf(W), S = effortSteps(W), $ = moneyOf(W), B = modelsOf(W), U = subagentsOf(W), T = toolsOf(W), life = W.T.life >= 60 ? L.hour(W.T.life / 60) : L.minutes(W.T.life), none = { answer: "—", note: L.tooFew };
    return [
      { id: "compact", ...(a ? (a.keep ? { answer: L.okNow, note: L.keepsAbout } : { answer: L.modelAt(a.m.model, f.cmp(a.stops[a.at])), note: L.savesAbout(f.usd(Math.round(a.save))) }) : none),
        draw: (g, w, h) => { if (!a) return; const at = a.stops[a.at]; let c = a.m.grow[0]; const p = [c]; for (const x of a.m.grow.slice(1)) { if (c + x > at) c = a.m.restart; c += x; p.push(c); } g.beginPath(); g.moveTo(0, h); p.forEach((v, i) => g.lineTo((i / (p.length - 1)) * w, h - (v / at) * (h - 4))); g.lineTo(w, h); g.closePath(); g.fillStyle = P.cat[0]; g.fill(); } },
      { id: "rest", ...(R.cold.length ? { answer: L.over(life), note: L.someExtra(f.int(R.cold.length), f.int(R.long)) } : none),
        draw: (g, w, h) => { const top = Math.max(...R.cold.map((r) => r.extra), 0.01), far = 600, x0 = (Math.sqrt(W.T.life / far)) * w; g.fillStyle = P.muted; g.fillRect(0, h - 4, x0 - 4, 4); g.fillStyle = P.cat[4]; for (const r of R.cold) { const v = Math.max(3, (r.extra / top) * h); g.fillRect(Math.min(1, Math.sqrt(r.gap / far)) * (w - 3), h - v, 3, v); } } },
      { id: "effort", ...(S.jump ? { answer: L.fold(S.jump.r.name, f.dec(S.jump.k)), note: L.fromToShort(W.M.efforts[S.jump.r.base.e], W.M.efforts[S.jump.to.e]) } : none),
        draw: (g, w, h) => { const n = sum(S.rows.map((r) => r.steps.length)), gap = 14, bw = Math.min(46, (w - gap * (S.rows.length - 1)) / (n || 1)), top = Math.max(...S.rows.flatMap((r) => r.steps.map((s) => s.c)), 0.01); let x = 0; for (const r of S.rows) { for (const s of r.steps) { const v = (s.c / top) * (h - 2); g.fillStyle = effortColor(P, s.e); g.fillRect(x, h - v, bw - 2, v); x += bw; } x += gap; } } },
      { id: "money", ...($.all.c ? { answer: f.pct($.all.parts[0] / $.all.c), note: L.forReading } : none), draw: (g, w, h) => bar(g, h * 0.2, h * 0.6, w, $.all.parts.map((v, k) => [v, partColor(P, k)]), $.all.c) },
      { id: "models", ...(B.top ? { answer: L.dearest(W.M.models[B.top[0]]), note: L.eachTurn(f.usd(B.top[1])) } : none),
        draw: (g, w, h) => { const keys = ["turn", "steps", "out"] as const; keys.forEach((k, i) => { const y = ((i + 0.5) / keys.length) * h, top = Math.max(...B.rows.map((r) => r.v[k] ?? 0), 0.01); g.fillStyle = P.ghost; g.fillRect(0, y - 0.5, w, 1); for (const r of B.rows) { const v = r.v[k]; if (v === null) continue; g.beginPath(); g.arc(8 + (v / top) * (w - 16), y, 8, 0, 7); g.fillStyle = modelColor(P, r.m); g.fill(); g.lineWidth = 2; g.strokeStyle = P.page; g.stroke(); } }); } },
      { id: "subagents", ...(U.n ? { answer: f.pct(U.share), note: L.ofMoney } : none), draw: (g, w, h) => { const list = U.types.slice(0, 4), top = Math.max(...list.map((t) => t.o), 1), bh = h / 4; list.forEach((t, i) => bar(g, i * bh + 3, bh - 6, (t.o / top) * w, t.by.map((v, m) => [v, modelColor(P, m)]), t.o)); } },
      { id: "tools", ...(T.worst ? { answer: T.worst.name.length > 16 ? T.worst.name.slice(0, 15) + "…" : T.worst.name, note: L.ofFails(f.pct(T.worst.e / T.fails), f.int(T.fails)) } : T.tools.length ? { answer: L.noFails, note: L.last30 } : none),
        draw: (g, w, h) => { const list = T.tools.slice(0, 5), top = Math.max(...list.map((t) => t.n), 1), bh = h / 5; list.forEach((t, i) => { const v = (t.n / top) * w; g.fillStyle = P.cat[0]; g.fillRect(0, i * bh + 2, v, bh - 5); g.fillStyle = P.bad; g.fillRect(v - (t.e / t.n) * v, i * bh + 2, (t.e / t.n) * v, bh - 5); }); } },
    ];
  }, [W, P, f, L]);
  return <section className="asks"><h1 className="sr">{L.questions}</h1><div className="qlist">{rows.map((r) => <button key={r.id} onClick={() => go({ view: r.id })}><h2>{L.q[r.id]}</h2><Picture draw={r.draw} /><div className="a"><b>{r.answer}</b><span><Rich text={r.note} /></span></div></button>)}</div></section>;
}

// The frame around one question: where it sits among the others, the question, and its answer.
export function Ask({ id, answer, notes, tone, estimate, children }: { id: Question; answer: string; notes: ReactNode[]; tone?: string; estimate?: boolean; children: ReactNode }) {
  const { L, go } = useLook(), next = QUESTIONS[(QUESTIONS.indexOf(id) + 1) % QUESTIONS.length];
  useEffect(() => { const key = (e: KeyboardEvent) => { if (e.key === "Escape" && !document.querySelector("dialog[open]")) go({ view: "questions" }); }; addEventListener("keydown", key); return () => removeEventListener("keydown", key); }, [go]);
  return <section className="ask">
    <div className="qnav"><button className="back" onClick={() => go({ view: "questions" })}><svg viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7" /></svg>{L.questions}</button><button className="back" onClick={() => go({ view: next })}><span>{L.q[next]}</span><svg viewBox="0 0 24 24"><path d="M9 5l7 7-7 7" /></svg></button></div>
    <div className="qhead"><h1>{L.q[id]}{estimate ? <span className="guess">{L.estimate}</span> : null}</h1><div className="ans"><b className={tone}>{answer}</b>{notes.filter(Boolean).map((n, i) => <span key={i}>{typeof n === "string" ? <Rich text={n} /> : n}</span>)}</div></div>
    {children}
  </section>;
}

export function QuestionPage({ id, open }: { id: Question; open: (s: number, at: number) => void }) {
  return { compact: <Compact />, rest: <Rests open={open} />, effort: <Effort />, money: <Money />, models: <Models />, subagents: <Subagents />, tools: <Tools /> }[id];
}
