// Colors and canvas helpers of the timeline look. A model's color is its place in Model.models and a project's its slot, the
// same as the other look; the effort scale is one hue, stronger with effort.
import type { Model } from "../model.ts";

export type RGB = [number, number, number];
export const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const sum = (a: number[]) => a.reduce((x, y) => x + y, 0);
export const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
export const calm = () => matchMedia("(prefers-reduced-motion:reduce)").matches;

export const PALETTE = {
  light: { cat: ["#4453e6", "#f0562b", "#0a9b7a", "#c04fb8", "#d08c00", "#1fa3c9"], rest: "#8a91a8", eff: ["#c6cef9", "#90a2f3", "#5c63ea", "#4137a6", "#241d50"], noon: "#fbfcff", dawn: "#f3f2f6", night: "#d5dcec", ink: "#11162b", ink2: "#474e69", muted: "#666d88", hair: "rgba(17,22,43,.09)", ghost: "rgba(17,22,43,.26)", page: "#eceff6", good: "#0a7d4f", bad: "#c4322b", onHill: "#11162b" },
  dark: { cat: ["#6e7cff", "#f26a3d", "#1fa886", "#cb63c4", "#c48a12", "#2aa6cc"], rest: "#767e9b", eff: ["#353b76", "#4b57c5", "#7986f2", "#b5bbfb", "#ededfc"], noon: "#1f2744", dawn: "#181e37", night: "#0d1121", ink: "#eef0fa", ink2: "#b6bcd4", muted: "#8c93b0", hair: "rgba(226,231,255,.09)", ghost: "rgba(226,231,255,.3)", page: "#0b0e1b", good: "#4fd39a", bad: "#ff8379", onHill: "#ffffff" },
};
export type Palette = (typeof PALETTE)["light"];

export const modelColor = (P: Palette, m: number) => P.cat[m] ?? P.rest;
export const effortColor = (P: Palette, e: number) => P.eff[e] ?? P.rest;
export const projectColor = (P: Palette, M: Model, p: number) => P.cat[M.pSlots[M.projects[p]] ?? -1] ?? P.rest;
// The parts of a cost: reading, compacting or writing the cache, and what a break or the output costs.
export const partColor = (P: Palette, k: number) => [P.cat[0], P.cat[3], P.cat[4], P.cat[5], P.rest][k];

const seen = new Map<string, RGB>();
export const rgb = (hex: string): RGB => { let v = seen.get(hex); if (!v) seen.set(hex, (v = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as RGB)); return v; };
// Black or white text, whichever reads on this fill.
export const onFill = (c: RGB) => { const [r, g, b] = c.map((v) => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.23 ? "#0c1022" : "#fff"; };

export type G = CanvasRenderingContext2D;
// Sizes the canvas to its parent and clears it.
export function fit(cv: HTMLCanvasElement): [G, number, number] {
  const b = cv.parentElement!.getBoundingClientRect(), d = devicePixelRatio || 1, w = Math.round(b.width * d), h = Math.round(b.height * d);
  if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
  const g = cv.getContext("2d")!;
  g.setTransform(d, 0, 0, d, 0, 0); g.clearRect(0, 0, b.width, b.height); g.globalAlpha = 1;
  return [g, b.width, b.height];
}
export function font(g: G, size: number, weight = 500, wide = false) {
  g.font = `${weight} ${size}px system-ui, -apple-system, "Segoe UI", sans-serif`;
  if ("fontStretch" in g) g.fontStretch = wide ? "expanded" : "normal";
}
export const box = (g: G, x: number, y: number, w: number, h: number, r: number) => { g.beginPath(); g.roundRect(x, y, w, h, Math.max(0, Math.min(r, w / 2, h / 2))); };
// Cuts text to a width, at a space when there is one.
export function cut(g: G, text: string, max: number) {
  if (g.measureText(text).width <= max) return text;
  let t = text;
  while (t && g.measureText(t + "…").width > max) t = t.slice(0, Math.max(0, t.lastIndexOf(" ") > 0 ? t.lastIndexOf(" ") : t.length - 1));
  return t ? t + "…" : "";
}
// Runs step(0..1) over ms and returns how to stop it.
export function play(ms: number, step: (t: number) => void, wait = 0) {
  if (calm()) { step(1); return () => {}; }
  const t0 = performance.now() + wait;
  let id = requestAnimationFrame(function f(now) { const t = clamp((now - t0) / ms, 0, 1); step(t); if (t < 1) id = requestAnimationFrame(f); });
  return () => cancelAnimationFrame(id);
}
export const SMALL = 640;
