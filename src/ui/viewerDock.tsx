/* The 3D room's buttons, on Room Setup and Treatment, as in Estimate: standing in the room, turning it, zooming and back to
   the whole room. The buttons near the pointer grow, and each sends out an echo ring when pressed. */
import { useRef, useState } from 'react';
import type { Room3D } from './room3d';

const P = { fill: 'none', stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round' } as const;
const ICON: Record<string, React.ReactNode> = {
  eye: <><path d="M2.1 12.3a1 1 0 0 1 0-.6 10.8 10.8 0 0 1 19.8 0 1 1 0 0 1 0 .6 10.8 10.8 0 0 1-19.8 0" /><circle cx="12" cy="12" r="3" /></>,
  left: <><path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8" /><path d="M3 3v5h5" /></>,
  right: <><path d="M21 12a9 9 0 1 1-9-9 9.75 9.75 0 0 1 6.74 2.74L21 8" /><path d="M21 3v5h-5" /></>,
  in: <><circle cx="11" cy="11" r="8" /><path d="m21 21-4.35-4.35M11 8v6M8 11h6" /></>,
  out: <><circle cx="11" cy="11" r="8" /><path d="m21 21-4.35-4.35M8 11h6" /></>,
  reset: <path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7" />,
};
const calm = () => typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

function DockButton({ id, label, tip, onPress }: { id: string; label: string; tip: string; onPress: () => void }) {
  const [rings, setRings] = useState<number[]>([]), n = useRef(0);
  const press = () => {
    if (!calm()) { const r = ++n.current; setRings(x => [...x, r]); window.setTimeout(() => setRings(x => x.filter(q => q !== r)), 900); }
    onPress();
  };
  return (
    <button type="button" className="dock-b" data-dock={id} aria-label={label} title={`${label}: ${tip}`} onClick={press}>
      {ICON[id] ? <svg width="17" height="17" viewBox="0 0 24 24" aria-hidden="true" {...P}>{ICON[id]}</svg> : <span aria-hidden="true">360°</span>}
      {rings.map(r => <i key={r} className="dock-ring" aria-hidden="true" />)}
    </button>
  );
}

// eye and reset: what the screen does instead, where it keeps the view itself (Treatment).
export function ViewerDock({ room, eye, reset }: { room: () => Room3D | null; eye?: () => void; reset?: () => void }) {
  const box = useRef<HTMLDivElement>(null);
  const grow = (x: number | null) => box.current && box.current.querySelectorAll<HTMLElement>('.dock-b').forEach(b => {
    if (x == null) { b.style.transform = ''; return; }
    const r = b.getBoundingClientRect(); b.style.transform = `scale(${(1 + 0.32 * Math.max(0, 1 - Math.abs(x - (r.left + r.width / 2)) / 80)).toFixed(3)})`;
  });
  const go = (fn: (v: Room3D) => void) => () => { const v = room(); if (v) fn(v); };
  return (
    <div className="dock" ref={box} role="group" aria-label="Move round the room" onPointerMove={e => { if (e.pointerType === 'mouse' && !calm()) grow(e.clientX); }} onPointerLeave={() => grow(null)}>
      <DockButton id="eye" label="Eye level" tip="stand in the room; press again for the next wall" onPress={eye || go(v => v.eye())} />
      <DockButton id="left" label="Turn left" tip="a quarter to the left" onPress={go(v => v.orbit(-1))} />
      <DockButton id="right" label="Turn right" tip="a quarter to the right" onPress={go(v => v.orbit(1))} />
      <DockButton id="tour" label="Slow turn" tip="once round the room" onPress={go(v => v.tour())} />
      <DockButton id="in" label="Zoom in" tip="move closer" onPress={go(v => v.zoom(0.8))} />
      <DockButton id="out" label="Zoom out" tip="move back" onPress={go(v => v.zoom(1.25))} />
      <DockButton id="reset" label="Whole room" tip="back to the starting view" onPress={reset || go(v => v.reset())} />
    </div>
  );
}
