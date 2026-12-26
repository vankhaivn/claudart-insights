// What every page of the timeline look reads: the rows, the address, and the words, formats and colors of the moment.
import { createContext, useContext, useEffect, useRef, type RefObject } from "react";
import type { Fmt } from "../format.ts";
import type { Palette } from "./draw.ts";
import type { Place } from "./state.ts";
import type { Words } from "./strings.ts";
import type { World } from "./world.ts";

export type Look = { W: World; P: Palette; f: Fmt; L: Words; place: Place; go: (patch: Partial<Place>, opts?: { replace?: boolean }) => void };
export const LookContext = createContext<Look | null>(null);
export const useLook = () => useContext(LookContext)!;

// Calls back when the element's own size changes, not when it is first seen.
export function useResize(ref: RefObject<HTMLElement | null>, then: () => void) {
  const call = useRef(then); call.current = then;
  useEffect(() => {
    let was = "";
    const ro = new ResizeObserver(([e]) => { const now = `${Math.round(e.contentRect.width)}x${Math.round(e.contentRect.height)}`; if (was && was !== now) call.current(); was = now; });
    ro.observe(ref.current!);
    return () => ro.disconnect();
  }, [ref]);
}
export const minutes = (m: number) => ((Math.round(m) % 1440) + 1440) % 1440;
export const clock = (m: number) => { const v = minutes(m); return `${String(Math.floor(v / 60)).padStart(2, "0")}:${String(v % 60).padStart(2, "0")}`; };
