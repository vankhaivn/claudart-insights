// The tooltip of the drawn pictures: a name, what it belongs to, and a figure, beside the pointer.
import { useLayoutEffect, useRef, type ReactNode } from "react";
import { clamp } from "./draw.ts";

export type TipAt = { x: number; y: number; body: ReactNode; above?: boolean } | null;
export function Tip({ at }: { at: TipAt }) {
  const el = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (!at) return;
    const r = el.current!.getBoundingClientRect(), x = at.above ? at.x - r.width / 2 : at.x + 16 + r.width > innerWidth - 8 ? at.x - r.width - 16 : at.x + 16;
    el.current!.style.transform = `translate(${clamp(x, 8, Math.max(8, innerWidth - r.width - 8))}px,${clamp(at.above ? at.y - r.height - 8 : at.y + 16, 8, Math.max(8, innerHeight - r.height - 8))}px)`;
  });
  return <div className={`ttip${at ? " on" : ""}`} ref={el} aria-hidden={!at}>{at?.body}</div>;
}
export const TipBody = ({ title, lines = [], figure, small }: { title: string; lines?: [color: string | null, text: string][]; figure: string; small?: string }) => <>
  <strong>{title}</strong>
  {lines.map(([c, x], i) => <div className="m" key={i}>{c ? <i style={{ background: c }} /> : null}{x}</div>)}
  <div className="c">{figure}{small ? <small>{small}</small> : null}</div>
</>;
