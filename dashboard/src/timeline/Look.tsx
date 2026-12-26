// The timeline look: its header and the page the address names. It reads its own rows once, and again after each scan.
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { getJson } from "../api.ts";
import { useDash } from "../dash.ts";
import { labelOf, type Extra } from "../extra.ts";
import { LookContext, type Look as Ctx } from "./context.ts";
import { PALETTE, calm } from "./draw.ts";
import { Find } from "./Find.tsx";
import { QuestionList, QuestionPage } from "./Questions.tsx";
import { Session } from "./Session.tsx";
import { HOME, QUESTIONS, placeUrl, readPlace, type Place, type Question } from "./state.ts";
import { WORDS } from "./strings.ts";
import { Timeline } from "./Timeline.tsx";
import { buildWorld, type TimelineRows } from "./world.ts";
import "./look.css";

type Props = { extra?: Extra; theme: string; flipTheme: () => void; setLang: (l: "vi" | "en") => void; leave: () => void; scan: { busy: boolean; text: string; error?: string; run: () => void }; brand: string };

export function Look({ extra, theme, flipTheme, setLang, leave, scan, brand }: Props) {
  const { M, f, lang, t } = useDash(), L = WORDS[lang], P = theme === "dark" ? PALETTE.dark : PALETTE.light;
  const ids = useMemo(() => extra?.views.map((v) => v.id) ?? [], [extra]);
  const [place, setPlace] = useState(() => readPlace(location.pathname, location.search, ids));
  const [rows, setRows] = useState<{ M: typeof M; T: TimelineRows } | null>(null), [failed, setFailed] = useState("");
  const [finding, setFinding] = useState(false), [menu, setMenu] = useState(false), page = useRef<HTMLDivElement>(null);
  useEffect(() => { const back = () => setPlace(readPlace(location.pathname, location.search, ids)); addEventListener("popstate", back); return () => removeEventListener("popstate", back); }, [ids]);
  // Both sets of rows come from the same scan, so they change together.
  useEffect(() => { let on = true; getJson<TimelineRows>("/api/timeline").then((T) => { if (on) { setRows({ M, T }); setFailed(""); } }, (e: Error) => { if (on) setFailed(e.message); }); return () => { on = false; }; }, [M]);
  const W = useMemo(() => (rows ? buildWorld(rows.M, rows.T) : null), [rows]);

  const now = useRef(place); now.current = place;
  const go = useCallback<Ctx["go"]>((patch, { replace } = {}) => {
    const next = { ...now.current, ...patch }, url = placeUrl(next);
    if (url !== location.pathname + location.search) history[replace ? "replaceState" : "pushState"](null, "", url);
    now.current = next; setPlace(next);
  }, []);
  const known = place.view !== "session" || W?.M.sessions.some((s) => s.id === place.id), view = known ? place.view : "time";

  // The block that was clicked grows into the session's hill.
  const open = useCallback((s: number, from?: DOMRect, color?: string) => {
    go({ view: "session", id: rows!.M.sessions[s].id, at: -1 });
    if (!from || calm()) return;
    const el = document.createElement("div"), w = innerWidth - 94, y = innerHeight * 0.55; el.className = "fly"; el.style.background = color!; page.current!.append(el);
    const m = (a: number, b: number, c: number, d: number) => `translate(${a}px,${b}px) scale(${c / 100},${d / 100})`;
    el.animate([{ transform: m(from.x, from.y, from.width, from.height), opacity: 1 }, { transform: m(62, y, w, 4), opacity: 0.9, offset: 0.75 }, { transform: m(62, y, w, 2), opacity: 0 }], { duration: 520, easing: "cubic-bezier(.6,0,.2,1)" }).onfinish = () => el.remove();
  }, [go, rows]);
  useEffect(() => { const key = (e: KeyboardEvent) => { if (document.querySelector("dialog[open]") || (e.target as Element).tagName === "INPUT") return; if (e.key === "/" || ((e.metaKey || e.ctrlKey) && e.key === "k")) { e.preventDefault(); setFinding(true); } }; addEventListener("keydown", key); return () => removeEventListener("keydown", key); }, []);
  useEffect(() => { if (!menu) return; const off = (e: Event) => { if (!(e.target as Element).closest?.(".tools")) setMenu(false); }; addEventListener("pointerdown", off); return () => removeEventListener("pointerdown", off); }, [menu]);

  const asks = view === "questions" || QUESTIONS.includes(view as Question), ev = extra?.views.find((v) => v.id === view);
  const tab = (id: string, text: ReactNode, on: boolean, to: Partial<Place>) => <button key={id} aria-current={on ? "page" : undefined} onClick={() => go({ id: "", at: -1, ...to })}>{text}</button>;
  return <div className="look" ref={page}>
    <header className="top">
      <svg className="logo" viewBox="0 0 32 32" role="img" aria-label={brand} fill="none" stroke="currentColor" strokeWidth="3.2" strokeLinecap="round"><path d="M25.58 24.03A12.5 12.5 0 1 1 25.58 7.97" /><path d="M20.5 21.36A7 7 0 1 1 20.5 10.64" opacity=".5" /><circle cx="27.8" cy="16" r="2.6" fill="currentColor" stroke="none" /></svg>
      <nav className="tabs">
        {tab("time", L.timeline, view === "time" || view === "session", { view: "time", ...(view === "time" ? { day: "" } : {}) })}
        {tab("questions", L.questions, asks, { view: "questions" })}
        {extra?.views.map((v) => tab(v.id, labelOf(v.label, lang), view === v.id, { view: v.id }))}
      </nav>
      <button className="find" onClick={() => setFinding(true)} aria-label={L.find}><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5" /><path d="M15.5 15.5L21 21" /></svg><span>{L.find}</span></button>
      <div className={`tools${menu ? " open" : ""}`}>
        <button className="more" aria-label={L.menu} aria-expanded={menu} onClick={() => setMenu(!menu)}><svg viewBox="0 0 24 24"><path d="M5 12h.01M12 12h.01M19 12h.01" /></svg></button>
        <div className="set">
          <button className={`round${scan.busy ? " busy" : ""}`} disabled={scan.busy} onClick={scan.run} aria-label={t("refresh")} data-tip={JSON.stringify({ h: scan.error ? `${t("scanFail")}: ${scan.error}` : scan.text, r: [] })}><svg viewBox="0 0 24 24"><path d="M20 12a8 8 0 1 1-2.34-5.66" /><path d="M20 4v5h-5" /></svg>{scan.error ? <i className="bad" /> : null}</button>
          <button className="lang" onClick={() => setLang(lang === "vi" ? "en" : "vi")} aria-label={lang === "vi" ? "English" : "Tiếng Việt"}>{lang === "vi" ? "EN" : "VI"}</button>
          <button className="round" onClick={flipTheme} aria-label={t("theme")}><svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="8.5" /><path d="M12 3.5v17a8.5 8.5 0 0 0 0-17z" fill="currentColor" /></svg></button>
          <button className="old" onClick={leave}>{L.oldLook}</button>
        </div>
      </div>
    </header>
    {!W ? <p className="none">{failed || L.loading}</p> : <LookContext.Provider value={{ W, P, f, L, place, go }}>
      {ev ? <section className="hosted"><div className="wrap">{ev.render()}</div></section>
        : view === "session" ? <Session key={place.id} back={() => go({ view: "time", id: "", at: -1 })} />
        : view === "questions" ? <QuestionList /> : asks ? <QuestionPage id={view as Question} open={(s, at) => go({ view: "session", id: W.M.sessions[s].id, at, day: "" })} />
        : <Timeline open={open} />}
      {finding ? <Find close={() => setFinding(false)} open={(s) => { setFinding(false); go({ ...HOME, view: "session", id: W.M.sessions[s].id, by: place.by, arrange: place.arrange, range: "", ...around(W.M.sessions[s].day, W.days) }); }} /> : null}
    </LookContext.Provider>}
  </div>;
}
// The week around a day, so going back from a found session lands where it took place.
function around(day: string, days: string[]): Pick<Place, "from" | "to"> { const i = Math.max(0, days.indexOf(day)), a = Math.max(0, Math.min(i - 3, days.length - 7)); return { from: days[a], to: days[Math.min(days.length - 1, a + 6)] }; }
