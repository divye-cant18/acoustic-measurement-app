/* The room in 3D for Room Setup and Treatment (three.js): its box to scale, each part of each wall, the floor and the ceiling in their
   type's colour and texture (src/ui/looks.ts), doors and windows, and a camera that glides to the surface being
   edited. Walls between the camera and the room lower themselves, as on an architect's model. It builds up as the
   room is entered: nothing, then the floor (length and width), then the walls (height). It draws what the screen hands
   it (Snapshot, and on Treatment the plan's product pieces) and nothing else: it measures and estimates nothing. createRoom3D returns null where WebGL is not
   available (the screen keeps its flat sketch). It draws only while something moves, then rests; one material per type
   is shared by every piece of it, and the shadows are worked out again only when the room changes. */
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { CSS2DObject, CSS2DRenderer } from 'three/addons/renderers/CSS2DRenderer.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { lookOf } from './looks';

/* The look and the movement are those of Estimate's room (30 December 2026): walls rise one after another as the camera
   eases in, products glide and fade into place piece by piece, fade out when they go and glide when the layout moves them;
   the product pointed at glows; ceiling products are see-through from above; soft shadows. What is dragged, the speakers
   and the reflection points are this app's own. Nothing moves by itself for people who ask for less motion. */
// Shadows sharp where a thing touches and softer the further it is from what it falls on. shadowRadius: see sun.shadow.radius.
const SOFT = `
  vec2 softSpot( int i, float n, float turn ) { float r = sqrt( ( float( i ) + 0.5 ) / n ), a = float( i ) * 2.39996323 + turn; return r * vec2( cos( a ), sin( a ) ); }
  float softShadow( sampler2D map, vec3 c, vec2 size, float wide ) {
    float turn = fract( 52.9829189 * fract( dot( gl_FragCoord.xy, vec2( 0.06711056, 0.00583715 ) ) ) ) * 6.2831853, sum = 0.0, hits = 0.0, lit = 0.0;
    vec2 px = 1.0 / size; float reach = min( 24.0, wide * 0.06 );
    for ( int i = 0; i < 8; i ++ ) { float d = unpackRGBAToDepth( texture2D( map, c.xy + softSpot( i, 8.0, turn ) * px * reach ) ); if ( d < c.z ) { sum += d; hits += 1.0; } }
    if ( hits < 0.5 ) return 1.0; if ( hits > 7.5 ) return 0.0;   // all in the light, or all in the shade: nothing to soften
    float r = clamp( ( c.z - sum / hits ) * wide, 1.2, 32.0 );
    for ( int i = 0; i < 12; i ++ ) lit += texture2DCompare( map, c.xy + softSpot( i, 12.0, turn ) * px * r, c.z );
    return lit / 12.0;
  }
`;
// Colours as they are chosen, highlights eased off (the Khronos neutral curve), as in Estimate.
const NEUTRAL = `vec3 CustomToneMapping( vec3 color ) {
  color *= toneMappingExposure;
  float x = min( color.r, min( color.g, color.b ) ); color -= x < 0.08 ? x - 6.25 * x * x : 0.04;
  float peak = max( color.r, max( color.g, color.b ) ); if ( peak < 0.76 ) return color;
  float top = 1.0 - 0.0576 / ( peak - 0.52 ); color *= top / peak;
  return mix( color, vec3( top ), 1.0 - 1.0 / ( 0.15 * ( peak - top ) + 1.0 ) );
}`;
const chunk = THREE.ShaderChunk as Record<string, string>;
if (!chunk.shadowmap_pars_fragment.includes('softShadow')) {
  chunk.shadowmap_pars_fragment = chunk.shadowmap_pars_fragment.replace('float getShadow(', `${SOFT}\n\tfloat getShadow(`)
    .replace('#if defined( SHADOWMAP_TYPE_PCF )', 'return softShadow( shadowMap, shadowCoord.xyz, shadowMapSize, shadowRadius );\n\t\t#if defined( SHADOWMAP_TYPE_PCF )');
  chunk.tonemapping_pars_fragment = chunk.tonemapping_pars_fragment.replace('vec3 CustomToneMapping( vec3 color ) { return color; }', NEUTRAL);
}

/* eslint-disable @typescript-eslint/no-explicit-any */
// A part of a wall from its left end, as fractions of its length; a door or window: fractions along it, heights in m.
// id: a part that can be dragged (a section; the wall's own type fills what is left).
export interface Part3D { id?: string; type: string; f0: number; f1: number; info: string }
// id and n: which door or window it is (the nth of its entry), for dragging it.
export interface Opening3D { kind: string; f0: number; f1: number; z0: number; z1: number; id: string; n: number; glass?: boolean }
// Something on a wall: what covers part of it, or equipment ticked in Room Setup (type: its kind).
export interface Thing3D { id: string; what: 'cover' | 'equipment'; type: string; info: string; f0: number; f1: number; z0: number; z1: number }
// A part of the floor or ceiling that is something else: its centre from the room's, and its size, in m.
export interface Patch3D { id: string; key: 'floor' | 'ceiling'; type: string; info: string; x: number; z: number; w: number; h: number }
export interface Wall3D { key: 'wall1' | 'wall2' | 'wall3' | 'wall4'; name: string; parts: Part3D[]; ops: Opening3D[]; things: Thing3D[] }
export interface Snapshot {
  L: number; W: number; H: number; floorOk: boolean; wallsOk: boolean; size: string; message: string;
  walls: Wall3D[]; patches: Patch3D[]; floor: { type: string; info: string }; ceiling: { type: string; info: string };
}
/* A product piece to draw (the Treatment step, from AM.services.placement): on a wall (u along it from its left end, z up
   from the floor, in m) or on the ceiling (x along the length, z along the width, from the room's centre; w × h its
   footprint). look: how its face is drawn; shape: its outline on the ceiling; depth and gap (off the surface) in m. */
export interface Piece3D {
  item?: string; idx?: number; // the plan item it belongs to and its number in it
  key: string; ghost: boolean; look: string; shape: string; depth: number; gap: number; hung: boolean; info: string;
  u0?: number; u1?: number; z0?: number; z1?: number; x?: number; z?: number; w?: number; h?: number;
}
/* Something held in the drawing: a door or window, a part of a wall or what is on it ('sec:' + the section's id, a
   Thing3D's or a Patch3D's id), or a piece of a product. to: where it would land if let go there, as the
   screen decides (null: it stays where it was): on a wall u its left end and z its bottom, in m of the drawn wall; on the
   ceiling and floor x and z its centre. say: that place in words, shown beside the pointer. snap: the room with it there
   (all but a product's piece, which is drawn by itself). */
export type Held3D = { what: 'opening'; key: string; id: string; n: number } | { what: 'thing'; key: string; id: string } | { what: 'piece'; key: string; item: string; idx: number } | { what: 'sound'; key: 'floor'; id: string };
export interface Spot3D { key: string; u: number; z: number; say: string; snap?: Snapshot; sound?: Sound3D }
/* Speakers, the listener and the reflection points (the Treatment step, src/ui/sound.ts), in m from the room's centre, y up
   from the floor. path: from the speaker over the surfaces to the listener. A point is a mark of one size at any distance: a
   1st reflection carries its number n (1 and 2 are the two to treat first), a 2nd one is a small dot. state: 'first' and
   'second' priority, 'covered' by treatment, 'unknown' (its surface is not chosen) or 'other'. facts and why: what the tooltip
   says of it. face: the surface it is on. A tap hands over 'sound:' or 'point:' and its id. */
export interface Point3D { id: string; order: 1 | 2; n: number; state: 'first' | 'second' | 'other' | 'covered' | 'unknown'; covered: boolean; x: number; y: number; z: number; face: string; path: [number, number, number][]; title: string; facts: [string, string][]; why: string; info: string }
export interface Sound3D { things: { id: string; kind: 'speaker' | 'listener'; name: string; x: number; y: number; z: number }[]; points: Point3D[] }
export interface Moves3D { hint: string; can(h: Held3D): boolean; to(h: Held3D, key: string, u: number, z: number): Spot3D | null; drop(h: Held3D, at: Spot3D): void }
export type View3D = 'overview' | 'wall' | 'eye';
export interface Room3D { update(s: Snapshot): void; mark(k: string): void; focus(k: string): void; orbit(dir: number): void; zoom(f: number): void; eye(turn?: number): void; reset(): void; tour(): void; products(list: Piece3D[]): void; sound(s: Sound3D | null, picked: string | null): void; view(v: View3D, k?: string, from?: Angle3D | null, on?: string[]): void; angle(): Angle3D | null; dispose(): void }
/* The side the whole room is seen from. Kept per project while the app is open, so Treatment shows the room as it was left
   on Room Setup: one room, now with the products in it. */
export interface Angle3D { theta: number; phi: number }
const kept: Record<string, Angle3D> = {};
export const keepAngle = (project: string, a: Angle3D | null) => { if (a) kept[project] = a; };
export const keptAngle = (project: string): Angle3D | null => kept[project] || null;

const T = 0.12, CUT = 0.14;   // wall thickness (m); a lowered wall keeps 14 % of its height
// Wall 1 runs along the length, Wall 2 along the width, and so on round the room (corners as fractions of L and W).
const ENDS: Record<string, [[number, number], [number, number]]> = { wall1: [[0, 0], [1, 0]], wall2: [[1, 0], [1, 1]], wall3: [[1, 1], [0, 1]], wall4: [[0, 1], [0, 0]] };
const TILE: Record<string, number> = { felt: 0.6, slots: 0.6, perf: 0.6, plaster: 1.2, drywall: 1.2, brick: 0.72, block: 1.2, concrete: 1.6, wood: 0.8, fabric: 0.6, panels: 0.6, ctiles: 1.2, metal: 0.6, carpet: 0.5, tiles: 1.2, vinyl: 1.6 };
const ROUGH: Record<string, number> = { felt: 1, slots: 0.75, perf: 0.7, plaster: 0.92, drywall: 0.9, brick: 0.95, block: 0.93, concrete: 0.88, wood: 0.62, fabric: 1, panels: 0.8, ctiles: 0.95, metal: 0.38, carpet: 1, tiles: 0.35, vinyl: 0.55, mirror: 0.06 };

const LENS = 34;   // the outside views' field of view (degrees)
const DOCK = 62;   // the height the buttons take at the bottom of the drawing (px): the room is framed above them
const clamp01 = (x: number) => Math.max(0, Math.min(1, x)), out3 = (p: number) => 1 - (1 - p) ** 3, out5 = (p: number) => 1 - (1 - p) ** 5;

// onPick: a tap on a surface (its key; bare: on the wall itself, not on something on it), or on nothing (null). It never moves the page.
export function createRoom3D(host: HTMLElement, onPick: (k: string | null, bare?: boolean) => void, moves?: Moves3D, start?: Angle3D | null): Room3D | null {
  let renderer: THREE.WebGLRenderer;
  try {
    renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
    if (!renderer.getContext()) throw new Error('no WebGL');
  } catch { return null; }
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.shadowMap.autoUpdate = false;   // worked out again only when the room changes (see shade)
  renderer.toneMapping = THREE.CustomToneMapping; renderer.toneMappingExposure = 1;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  host.appendChild(renderer.domElement);
  const labels = new CSS2DRenderer(); labels.domElement.className = 'v-labels'; host.appendChild(labels.domElement);
  const div = (cls: string, text = '') => { const d = document.createElement('div'); d.className = cls; d.textContent = text; host.appendChild(d); return d; };
  const touch = !!window.matchMedia && window.matchMedia('(pointer: coarse)').matches;
  const tip = div('v-tip'), hint = div('v-hint', moves ? moves.hint : touch ? 'Swipe sideways to turn · tap a wall to see what it is' : 'Drag to turn · click a wall to see what it is'), size = div('v-size'), msg = div('v-msg');

  const scene = new THREE.Scene();
  const pmrem = new THREE.PMREMGenerator(renderer), env = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environment = env;
  const camera = new THREE.PerspectiveCamera(LENS, 1, 0.05, 200);
  const controls = new OrbitControls(camera, renderer.domElement);
  Object.assign(controls, { enableDamping: true, dampingFactor: 0.12, enablePan: false, minDistance: 1.2, maxDistance: 40 });
  controls.maxPolarAngle = Math.PI * 0.49;
  // On a touch screen a sideways swipe turns the room and an up-and-down one scrolls the page past it (OrbitControls would
  // otherwise keep every touch, and the page could not be scrolled with a finger on the drawing).
  renderer.domElement.style.touchAction = 'pan-y';

  // light: high and slightly behind, so ceiling products cast soft shadows onto the floor; sky fill; a little from the other side
  scene.add(new THREE.HemisphereLight(0xffffff, 0xebe7e2, 1.45));
  const sun = new THREE.DirectionalLight(0xfff8ef, 1.1), SHADOW = touch ? 1024 : 2048;
  sun.position.set(-5, 16, 7); sun.castShadow = true; sun.shadow.mapSize.set(SHADOW, SHADOW);
  Object.assign(sun.shadow.camera, { left: -12, right: 12, top: 12, bottom: -12, near: 1, far: 50 });
  sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.025;
  scene.add(sun);
  const fill = new THREE.DirectionalLight(0xffffff, 0.5); fill.position.set(8, 6, -12); scene.add(fill);
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(80, 80), new THREE.ShadowMaterial({ opacity: 0.14 }));
  ground.rotation.x = -Math.PI / 2; ground.position.y = -0.16; ground.receiveShadow = true; scene.add(ground);

  /* ---------- surfaces: a painted texture per type, in its own colour ---------- */
  const cache: Record<string, THREE.CanvasTexture> = {}, aniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  const rng = (seed: number) => { let s = seed; return () => (s = (s * 16807) % 2147483647) / 2147483647; };
  const tone = (hex: string, dl: number) => { const c = new THREE.Color(hex); c.offsetHSL(0, 0, dl); return `#${c.getHexString()}`; };
  function paint(key: string, c: string, lk: string) {
    const N = 512, cv = document.createElement('canvas'); cv.width = cv.height = N;
    const g = cv.getContext('2d')!, r = rng(key.length * 7919 + key.charCodeAt(key.length - 1) * 31 + 13);
    const base = (col: string) => { g.fillStyle = col; g.fillRect(0, 0, N, N); };
    const speck = (n: number, a: number, sz = 2) => { for (let i = 0; i < n; i++) { g.fillStyle = r() > 0.5 ? `rgba(255,255,255,${a})` : `rgba(0,0,0,${a})`; g.fillRect(r() * N, r() * N, sz * r() + 0.6, sz * r() + 0.6); } };
    if (lk === 'brick' || lk === 'block') {
      const rows = lk === 'brick' ? 8 : 4, h = N / rows, bw = N / (lk === 'brick' ? 4 : 2), gap = lk === 'brick' ? 4 : 3;
      base(lk === 'brick' ? '#E7DDD7' : tone(c, -0.08));
      for (let y = 0; y < rows; y++) for (let x = -1; x < N / bw + 1; x++) { g.fillStyle = tone(c, (r() - 0.5) * 0.09); g.fillRect(x * bw + (y % 2 ? bw / 2 : 0) + gap, y * h + gap, bw - 2 * gap, h - 2 * gap); }
      speck(2500, 0.05);
    } else if (lk === 'wood') {
      for (let b = 0; b < 4; b++) { g.fillStyle = tone(c, (r() - 0.5) * 0.07); g.fillRect(b * N / 4, 0, N / 4, N); }
      g.lineWidth = 1.2;
      for (let i = 0; i < 70; i++) { const x0 = r() * N; g.strokeStyle = `rgba(80,45,20,${0.05 + r() * 0.07})`; g.beginPath(); for (let y = 0; y <= N; y += 16) g.lineTo(x0 + Math.sin(y / 40 + i) * 4, y); g.stroke(); }
      g.fillStyle = 'rgba(60,35,15,.35)'; for (let b = 1; b <= 4; b++) g.fillRect(b * N / 4 - 2, 0, 3, N);
    } else if (lk === 'panels') {
      base(c); speck(1800, 0.04);
      for (let x = 0; x < N; x += N / 8) { const gr = g.createLinearGradient(x, 0, x + 18, 0); gr.addColorStop(0, 'rgba(0,0,0,.42)'); gr.addColorStop(0.6, 'rgba(0,0,0,.12)'); gr.addColorStop(1, 'rgba(255,255,255,.08)'); g.fillStyle = gr; g.fillRect(x, 0, 18, N); }
    } else if (lk === 'fabric') {
      base(c);
      for (let x = 0; x < N; x += 64) { const gr = g.createLinearGradient(x, 0, x + 64, 0); gr.addColorStop(0, 'rgba(0,0,0,.14)'); gr.addColorStop(0.5, 'rgba(255,255,255,.14)'); gr.addColorStop(1, 'rgba(0,0,0,.14)'); g.fillStyle = gr; g.fillRect(x, 0, 64, N); }
      speck(3000, 0.03, 1);
    } else if (lk === 'concrete') {
      base(c);
      for (let i = 0; i < 40; i++) { const x = r() * N, y = r() * N, rad = 30 + r() * 90, gr = g.createRadialGradient(x, y, 0, x, y, rad); gr.addColorStop(0, `rgba(0,0,0,${0.04 + r() * 0.05})`); gr.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = gr; g.fillRect(x - rad, y - rad, 2 * rad, 2 * rad); }
      speck(3500, 0.08, 1.6);
    } else if (lk === 'tiles' || lk === 'ctiles') {
      base(lk === 'tiles' ? '#EFE9E4' : '#F2EFEC'); const n = 2, s = N / n;
      for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) { g.fillStyle = tone(c, (r() - 0.5) * 0.05); g.fillRect(i * s + 3, j * s + 3, s - 6, s - 6); }
      if (lk === 'ctiles') speck(2600, 0.12, 1.4); else speck(1200, 0.03);
    } else if (lk === 'carpet') {
      base(c); speck(16000, 0.07, 1.4);
    } else if (lk === 'metal') {
      base(c); for (let y = 0; y < N; y += 2) { g.fillStyle = `rgba(255,255,255,${r() * 0.06})`; g.fillRect(0, y, N, 1); }
      g.fillStyle = 'rgba(0,0,0,.18)'; for (let y = 0; y < N; y += N / 4) g.fillRect(0, y, N, 3);
    } else if (lk === 'vinyl') {
      base(c); g.strokeStyle = 'rgba(255,255,255,.07)'; g.lineWidth = 6;
      for (let i = 0; i < 12; i++) { g.beginPath(); g.moveTo(0, r() * N); g.bezierCurveTo(N / 3, r() * N, 2 * N / 3, r() * N, N, r() * N); g.stroke(); }
    } else if (lk === 'felt') {
      base(c); speck(9000, 0.05, 1.2);
    } else if (lk === 'slots') {
      base(c); g.fillStyle = 'rgba(30,15,8,.55)'; for (let x = 10; x < N; x += N / 10) g.fillRect(x, 0, 8, N);
    } else if (lk === 'perf') {
      base(c); g.fillStyle = 'rgba(0,0,0,.32)'; for (let y = 8; y < N; y += 16) for (let x = 8; x < N; x += 16) { g.beginPath(); g.arc(x, y, 2.6, 0, Math.PI * 2); g.fill(); }
    } else if (lk === 'drywall') {
      base(c); speck(1500, 0.025); g.fillStyle = 'rgba(255,255,255,.35)'; g.fillRect(N - 3, 0, 3, N);
    } else if (lk === 'emboss') {   // a treatment product's pressed relief: soft waves, light above and shade below
      base(c); speck(5000, 0.04, 1.2); g.lineWidth = 10;
      for (let y = -32; y < N + 32; y += 32) {
        [[-4, 'rgba(255,255,255,.16)'], [5, 'rgba(0,0,0,.16)']].forEach(([d, col]) => { g.strokeStyle = col as string; g.beginPath(); for (let x = 0; x <= N; x += 8) g.lineTo(x, y + (d as number) + Math.sin(x / 40) * 10); g.stroke(); });
      }
    } else if (lk === 'rain') {     // short pressed strokes, as on the rain-pattern panel
      base(c); speck(4000, 0.04, 1.2);
      for (let i = 0; i < 420; i++) { const x = r() * N, y = r() * N, l = 10 + r() * 22; g.fillStyle = 'rgba(0,0,0,.18)'; g.fillRect(x, y, 3, l); g.fillStyle = 'rgba(255,255,255,.12)'; g.fillRect(x - 2, y, 2, l); }
    } else if (lk === 'print') {    // a printed panel: soft shapes over felt
      base(c); speck(6000, 0.04, 1.2);
      for (let i = 0; i < 7; i++) { const x = r() * N, y = r() * N, rad = 60 + r() * 140, gr = g.createRadialGradient(x, y, 0, x, y, rad); gr.addColorStop(0, `rgba(255,255,255,${0.10 + r() * 0.1})`); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(x - rad, y - rad, 2 * rad, 2 * rad); }
    } else { base(c); speck(2600, 0.035); }
    const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = aniso;
    return t;
  }
  // A type's material, made once and shared by every piece of it (a change to the room never copies or uploads a texture
  // again); its texture repeats in metres through each piece's own coordinates (tiled). Not chosen yet: light grey.
  const mats: Record<string, THREE.Material> = {};
  const keep = <M extends THREE.Material>(m: M) => { m.userData.shared = true; return m; };
  const BLANK = keep(new THREE.MeshStandardMaterial({ color: 0xEDE8E6, roughness: 0.95 }));
  function surface(kind: string, type: string): THREE.Material {
    const l = lookOf(kind, type), key = `${kind}:${type}`;
    if (!l) return BLANK;
    if (!mats[key]) {
      mats[key] = keep(l.look === 'mirror'
        ? new THREE.MeshStandardMaterial({ color: new THREE.Color(l.color), roughness: ROUGH.mirror, metalness: 0.9, envMapIntensity: 1.2 })
        : new THREE.MeshStandardMaterial({ map: cache[key] || (cache[key] = paint(key, l.color, l.look)), roughness: ROUGH[l.look] ?? 0.85, metalness: l.look === 'metal' ? 0.55 : 0, envMapIntensity: 0.5 }));
    }
    return mats[key];
  }
  const tileOf = (kind: string, type: string) => { const l = lookOf(kind, type); return (l && TILE[l.look]) || 1; };
  // A piece's texture coordinates in tiles: on a box w × h × d, each face by its own two sides (BoxGeometry's faces:
  // ±x d × h, ±y w × d, ±z w × h); on a plane w × h.
  function tiled<G extends THREE.BufferGeometry>(geo: G, w: number, h: number, d: number | null, tile: number) {
    const uv = geo.attributes.uv as THREE.BufferAttribute, faces: [number, number][] = d == null ? [[w, h]] : [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]];
    for (let i = 0; i < uv.count; i++) { const [a, b] = faces[d == null ? 0 : Math.floor(i / 4)]; uv.setXY(i, uv.getX(i) * a / tile, uv.getY(i) * b / tile); }
    return geo;
  }
  const FRAME = keep(new THREE.MeshStandardMaterial({ color: 0x3B3536, roughness: 0.4, metalness: 0.6, envMapIntensity: 0.8 }));
  const WHITE = keep(new THREE.MeshStandardMaterial({ color: 0xF4F1EF, roughness: 0.6, envMapIntensity: 0.5 }));
  const LEAF = keep(new THREE.MeshStandardMaterial({ color: 0xF7F4F2, roughness: 0.45, envMapIntensity: 0.6 }));
  // glass: see-through without writing depth, so panes behind each other never flicker as the view turns
  const PANE = keep(new THREE.MeshStandardMaterial({ color: 0xDCEFF3, transparent: true, opacity: 0.26, roughness: 0.05, metalness: 0, envMapIntensity: 1.4, depthWrite: false }));
  const GLOW = keep(new THREE.MeshBasicMaterial({ color: 0xF07832, transparent: true, opacity: 0.85 }));
  const DARK = keep(new THREE.MeshStandardMaterial({ color: 0x2B2829, roughness: 0.55, envMapIntensity: 0.6 }));
  const SCREEN = keep(new THREE.MeshStandardMaterial({ color: 0x18222E, roughness: 0.12, metalness: 0.3, envMapIntensity: 1.2 }));
  const PIPE = keep(new THREE.MeshStandardMaterial({ color: 0xA9A4A2, roughness: 0.45, metalness: 0.5, envMapIntensity: 0.7 }));
  const LAMP = keep(new THREE.MeshBasicMaterial({ color: 0xFFF7E8 }));
  // Soft shading where a wall meets the floor (darkest at the canvas's top) and the soft shadow a panel leaves on its wall.
  function overlay(w: number, h: number, opacity: number, draw: (g: CanvasRenderingContext2D) => void) {
    const cv = document.createElement('canvas'); cv.width = w; cv.height = h; draw(cv.getContext('2d')!);
    const map = new THREE.CanvasTexture(cv); map.colorSpace = THREE.SRGBColorSpace;
    return keep(new THREE.MeshBasicMaterial({ map, transparent: true, opacity, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, toneMapped: false }));
  }
  const SHADE = overlay(4, 128, 0.8, g => { for (let i = 0; i < 128; i++) { g.fillStyle = `rgba(48,38,28,${(0.4 * (1 - i / 127) ** 2.4).toFixed(4)})`; g.fillRect(0, i, 4, 1); } });
  const CONTACT = overlay(256, 256, 0.65, g => { g.shadowColor = 'rgba(40,30,20,.6)'; g.shadowBlur = 16; g.shadowOffsetX = 1000; g.fillStyle = '#000'; g.fillRect(22 - 1000, 22, 212, 212); });
  const glassOf = (hex: string) => mats[`glass:${hex}`] || (mats[`glass:${hex}`] = keep(new THREE.MeshStandardMaterial({ color: new THREE.Color(hex), transparent: true, opacity: 0.38, roughness: 0.05, metalness: 0.05, envMapIntensity: 1.5, depthWrite: false })));

  /* ---------- the room ---------- */
  const still = !!window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;   // then everything changes at once
  let snap: Snapshot | null = null, sel = '', room: THREE.Group | null = null, glow: THREE.Group | null = null, sig = '', lastKey = '', lastSpan = 0, settle = 0, dragging = false;
  let walls: Record<string, THREE.Group> = {}, badges: Record<string, CSS2DObject> = {};
  function frameOf(k: string) {
    const s = snap!, [[ax, ay], [bx, by]] = ENDS[k], A = { x: ax * s.L, y: ay * s.W }, B = { x: bx * s.L, y: by * s.W };
    const len = Math.hypot(B.x - A.x, B.y - A.y), d = { x: (B.x - A.x) / len, y: (B.y - A.y) / len };
    return { A, d, n: { x: -d.y, y: d.x }, len };   // n: into the room
  }
  // A box on the wall: u along it, z up; off: its distance in front of the inner face (into the room is positive).
  // tile: the texture's size in m, for a piece with a type's texture.
  function onWall(f: ReturnType<typeof frameOf>, u0: number, u1: number, z0: number, z1: number, depth: number, off: number, mat: THREE.Material, tile?: number) {
    const s = snap!, uc = (u0 + u1) / 2, px = f.A.x + f.d.x * uc + f.n.x * off, py = f.A.y + f.d.y * uc + f.n.y * off, w = Math.max(u1 - u0, 0.001), h = Math.max(z1 - z0, 0.001);
    const geo = new THREE.BoxGeometry(w, h, depth), m = new THREE.Mesh(tile ? tiled(geo, w, h, depth, tile) : geo, mat);
    m.position.set(px - s.L / 2, (z0 + z1) / 2, py - s.W / 2); m.rotation.y = -Math.atan2(f.d.y, f.d.x);
    m.castShadow = true; m.receiveShadow = true;
    return m;
  }
  type Rect = { u0: number; u1: number; z0: number; z1: number };
  const minus = (rects: Rect[], h: Rect) => rects.flatMap(r => {
    if (h.u1 <= r.u0 || h.u0 >= r.u1 || h.z1 <= r.z0 || h.z0 >= r.z1) return [r];
    const a = Math.max(r.u0, h.u0), b = Math.min(r.u1, h.u1);
    return [{ u0: r.u0, u1: a, z0: r.z0, z1: r.z1 }, { u0: b, u1: r.u1, z0: r.z0, z1: r.z1 }, { u0: a, u1: b, z0: r.z0, z1: h.z0 }, { u0: a, u1: b, z0: h.z1, z1: r.z1 }]
      .filter(x => x.u1 - x.u0 > 0.005 && x.z1 - x.z0 > 0.005);
  });
  function buildWall(w: Wall3D) {
    const g = new THREE.Group(), f = frameOf(w.key), H = snap!.H, k = w.key, len = f.len;
    g.userData = Object.assign({ k }, f);
    const ops = w.ops.map(o => ({ kind: o.kind, id: o.id, n: o.n, glass: o.glass, u0: o.f0 * len, u1: o.f1 * len, z0: o.z0, z1: Math.min(o.z1, H) })).filter(o => o.u1 > o.u0);
    w.parts.forEach(p => {
      const u0 = p.f0 * len, u1 = p.f1 * len;
      if (u1 - u0 <= 0) return;
      let rects: Rect[] = [{ u0, u1, z0: 0, z1: H }];
      ops.forEach(o => { rects = minus(rects, o); });
      const l = lookOf('wall', p.type), info = `${w.name} · ${p.info}`, held: Held3D | undefined = p.id ? { what: 'thing', key: k, id: `sec:${p.id}` } : undefined;
      rects.forEach(r => {
        if (l && l.look === 'glass') {
          const pane = onWall(f, r.u0, r.u1, r.z0, r.z1, 0.014, -T / 2, glassOf(l.color)); pane.castShadow = false; pane.userData = { k, info, held }; g.add(pane);
          const bars = [onWall(f, r.u0, r.u1, r.z0, r.z0 + 0.07, 0.06, -T / 2, FRAME), onWall(f, r.u0, r.u1, r.z1 - 0.05, r.z1, 0.06, -T / 2, FRAME)];
          const cols = Math.max(1, Math.round((r.u1 - r.u0) / 1.1));
          for (let i = 0; i <= cols; i++) { const u = r.u0 + (r.u1 - r.u0) * i / cols; bars.push(onWall(f, Math.max(r.u0, u - 0.025), Math.min(r.u1, u + 0.025), r.z0, r.z1, 0.06, -T / 2, FRAME)); }
          bars.forEach(b => { b.userData = { k, info, held }; g.add(b); });
        } else {
          const m = onWall(f, r.u0, r.u1, r.z0, r.z1, T, -T / 2, surface('wall', p.type), tileOf('wall', p.type)); m.userData = { k, info, held }; g.add(m);
          if (r.z0 < 0.01 && r.z1 > 0.3 && r.u1 - r.u0 > 0.05) { const foot = atWall(new THREE.Mesh(new THREE.PlaneGeometry(r.u1 - r.u0, 0.3), SHADE), f, (r.u0 + r.u1) / 2, 0.15, 0.004); foot.rotation.z = Math.PI; foot.renderOrder = 1; g.add(foot); }
        }
      });
    });
    const along = atWall(new THREE.Mesh(new THREE.PlaneGeometry(len, 0.5), SHADE), f, len / 2, 0.016, 0.25); along.rotation.order = 'YXZ'; along.rotation.x = -Math.PI / 2; along.renderOrder = 1; g.add(along); // on the floor along it; under the floor once the wall is lowered
    ops.forEach(o => {
      const info = `${w.name} · ${o.kind === 'window' ? 'window' : o.kind === 'door' ? 'door' : 'opening'}`, held: Held3D = { what: 'opening', key: k, id: o.id, n: o.n }, add = (m: THREE.Mesh) => { m.userData = { k, info, held }; g.add(m); }, fw = 0.05;
      add(onWall(f, o.u0, o.u0 + fw, o.z0, o.z1, T + 0.02, -T / 2, WHITE)); add(onWall(f, o.u1 - fw, o.u1, o.z0, o.z1, T + 0.02, -T / 2, WHITE));
      add(onWall(f, o.u0, o.u1, o.z1 - fw, o.z1, T + 0.02, -T / 2, WHITE));
      if (o.kind === 'door') {
        add(onWall(f, o.u0 + fw, o.u1 - fw, 0, o.z1 - fw, 0.04, -0.03, o.glass ? PANE : LEAF));
        add(onWall(f, o.u1 - fw - 0.12, o.u1 - fw - 0.06, 1.0, 1.03, 0.06, 0.02, FRAME));
      } else if (o.kind === 'window') {
        add(onWall(f, o.u0, o.u1, o.z0, o.z0 + fw, T + 0.06, -T / 2 + 0.02, WHITE));
        const p = onWall(f, o.u0 + fw, o.u1 - fw, o.z0 + fw, o.z1 - fw, 0.012, -T / 2, PANE); p.castShadow = false; add(p);
        add(onWall(f, (o.u0 + o.u1) / 2 - 0.02, (o.u0 + o.u1) / 2 + 0.02, o.z0 + fw, o.z1 - fw, 0.04, -T / 2, WHITE));
      }
    });
    w.things.forEach(x => {
      const u0 = x.f0 * len, u1 = x.f1 * len, z1 = Math.min(x.z1, H), info = `${w.name} · ${x.info}`, held: Held3D = { what: 'thing', key: k, id: x.id };
      const add = (m: THREE.Mesh) => { m.userData = { k, info, held }; g.add(m); };
      if (u1 - u0 <= 0.001) return;
      if (x.what === 'equipment') { drawEquipment(x.type, f, u0, u1, x.z0, z1, add); return; }
      let rects: Rect[] = [{ u0, u1, z0: x.z0, z1 }];
      ops.forEach(o => { rects = minus(rects, o); });
      rects.forEach(r => add(onWall(f, r.u0, r.u1, r.z0, r.z1, 0.03, 0.017, surface('wall', x.type), tileOf('wall', x.type))));
    });
    return g;
  }
  // Equipment, simply drawn: what it is, not a make or a size.
  function drawEquipment(type: string, f: ReturnType<typeof frameOf>, u0: number, u1: number, z0: number, z1: number, add: (m: THREE.Mesh) => void) {
    const w = u1 - u0, h = z1 - z0, u = (u0 + u1) / 2, z = (z0 + z1) / 2, box = (a: number, b: number, c: number, e: number, d: number, off: number, m: THREE.Material) => add(onWall(f, a, b, c, e, d, off, m));
    if (type === 'services') { [[0.28, 0.05], [0.74, 0.035]].forEach(([p, r]) => { const c = new THREE.CylinderGeometry(r / 1.2, r / 1.2, w, 14); c.rotateZ(Math.PI / 2); add(atWall(new THREE.Mesh(c, PIPE), f, u, z0 + h * p, 0.07)); }); return; }
    const d = type === 'ac' ? 0.2 : type === 'speaker' ? 0.2 : type === 'display' ? 0.05 : type === 'electrical' ? 0.015 : 0.12;
    const body = atWall(new THREE.Mesh(new RoundedBoxGeometry(w, h, d, 2, Math.min(0.02, d / 3)), type === 'ac' || type === 'electrical' ? WHITE : type === 'other' ? PIPE : DARK), f, u, z, d / 2 + 0.002);
    body.castShadow = true; body.receiveShadow = true; add(body);
    if (type === 'ac') { box(u0 + 0.05, u1 - 0.05, z0 + 0.03, z0 + 0.06, 0.01, d + 0.001, DARK); box(u1 - 0.16, u1 - 0.08, z1 - 0.1, z1 - 0.08, 0.01, d + 0.001, PIPE); }
    else if (type === 'display') box(u0 + 0.02, u1 - 0.02, z0 + 0.02, z1 - 0.02, 0.006, d + 0.002, SCREEN);
    else if (type === 'electrical') [-0.25, 0.25].forEach(p => box(u + w * p - 0.018, u + w * p + 0.018, z - 0.018, z + 0.018, 0.006, d + 0.002, DARK));
    else if (type === 'speaker') [[0.3, 0.085], [0.74, 0.04]].forEach(([p, r]) => { const c = new THREE.CylinderGeometry(r, r, 0.012, 28); c.rotateX(Math.PI / 2); add(atWall(new THREE.Mesh(c, PIPE), f, u, z0 + h * p, d + 0.004)); });
  }
  // What covers part of the floor or ceiling, and the ceiling's further sections (seen from below, as the ceiling is).
  let patched: THREE.Mesh[] = [];
  function drawPatches() {
    patched.forEach(m => { if (m.parent) m.parent.remove(m); m.geometry.dispose(); }); patched = [];
    if (!snap || !room) return;
    snap.patches.forEach(p => {
      const up = p.key === 'floor', m = new THREE.Mesh(tiled(new THREE.PlaneGeometry(p.w, p.h), p.w, p.h, null, tileOf(p.key, p.type)), surface(p.key, p.type));
      m.rotation.x = up ? -Math.PI / 2 : Math.PI / 2; m.position.set(p.x, up ? 0.012 : snap!.H - (p.id === 'cover' ? 0.012 : 0.006), p.z); m.receiveShadow = true;
      m.userData = { k: p.key, info: `${up ? 'Floor' : 'Ceiling'} · ${p.info}`, held: { what: 'thing', key: p.key, id: p.id } as Held3D };
      room!.add(m); patched.push(m);
    });
  }
  // The surface being edited: a frame on a wall's inner face, and its badge lit.
  function drawGlow() {
    if (glow) { if (glow.parent) glow.parent.remove(glow); glow.traverse((c: any) => { if (c.isMesh) c.geometry.dispose(); }); }
    glow = null;
    Object.entries(badges).forEach(([k, b]) => b.element.classList.toggle('on', k === sel));
    const w = walls[sel];
    if (!w || !room || !snap) return;
    const f = frameOf(sel), H = snap.H, t = 0.035, off = 0.012, len = f.len;
    glow = new THREE.Group();
    [[0, len, H - t, H], [0, len, 0, t], [0, t, 0, H], [len - t, len, 0, H]].forEach(([a, b, c, d]) => { const m = onWall(f, a, b, c, d, 0.01, off, GLOW); m.castShadow = false; m.receiveShadow = false; glow!.add(m); });
    w.add(glow);
  }
  function badge(k: string, text: string, soft: boolean) {
    const el = document.createElement('button'); el.type = 'button'; el.className = soft ? 'badge3d soft' : 'badge3d'; el.textContent = text; el.setAttribute('aria-label', `Show ${text.length > 1 ? text.toLowerCase() : `Wall ${text}`}`);
    el.addEventListener('click', ev => { ev.stopPropagation(); onPick(k, true); });
    // Floor and Ceiling lie over the room: pressed where something behind them can be dragged, that is what is taken hold of.
    if (soft) el.addEventListener('pointerdown', ev => { if (holdable(hit(ev))) { ev.preventDefault(); cv.dispatchEvent(new PointerEvent('pointerdown', ev)); } });
    return new CSS2DObject(el);
  }
  function dispose(o: THREE.Object3D) {
    o.traverse((c: any) => {
      if (c.isMesh) { c.geometry.dispose(); if (c.material && !c.material.userData.shared) c.material.dispose(); }
      if (c.isCSS2DObject && c.element.parentNode) c.element.parentNode.removeChild(c.element);
    });
  }
  /* ---------- treatment products (the Treatment step): drawn on the walls and ceiling at their real size ----------
     A panel is a solid of its own thickness with softened edges, held off the wall by its air gap (its shadow shows
     it); a cloud hangs 450 mm below the ceiling on four wires; a ghost is a free spot where more of the product being
     edited would go. The colours only tell products apart. */
  const PRODUCT: Record<string, [string, string]> = {
    felt: ['#565B64', 'felt'], fluted: ['#7B7064', 'panels'], emboss: ['#8A8D92', 'emboss'], rain: ['#7E8288', 'rain'], strips: ['#6E6458', 'slots'],
    print: ['#666B74', 'print'], tile: ['#4F5966', 'felt'], roll: ['#B8B1A7', 'plaster'], wool: ['#CFC8BC', 'felt'], cloud: ['#E4DFD8', 'felt'], cloud3d: ['#D8D2C9', 'emboss'],
  };
  // One material per plan item, so pointing at a product lights up its own pieces only; those on the ceiling have their
  // own, to be seen through from above. The texture is shared.
  const lit = new Map<string, { mats: THREE.MeshStandardMaterial[]; level: number }>(), above = new Set<THREE.MeshStandardMaterial>();
  let hot: string | null = null;
  function productMat(look: string, item: string, up: boolean) {
    const tex = `product:${look}`, key = `${tex}:${up ? 'up' : 'wall'}:${item}`, [c, lk] = PRODUCT[look] || PRODUCT.felt;
    if (!mats[key]) {
      const t = cache[tex] || (cache[tex] = paint(tex, c, lk)), m = keep(new THREE.MeshStandardMaterial({ map: t, bumpMap: t, bumpScale: lk === 'emboss' || lk === 'rain' ? 2.5 : 0.8, roughness: 0.92, envMapIntensity: 0.45, emissive: 0xF07832, emissiveIntensity: 0, transparent: up }));
      mats[key] = m; if (up) above.add(m);
      const l = lit.get(item) || { mats: [], level: 0 }; l.mats.push(m); lit.set(item, l);
    }
    return mats[key];
  }
  const GHOST = keep(new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.4, depthWrite: false }));
  const GHOST_EDGE = keep(new THREE.MeshBasicMaterial({ color: 0x8A8180 }));
  const WIRE = keep(new THREE.MeshStandardMaterial({ color: 0x9C9394, roughness: 0.4, metalness: 0.6 }));
  let pieces: Piece3D[] = [], drawn: THREE.Object3D[] = [];
  // A mesh centred on a wall at u along it and z up, off in front of its inner face.
  function atWall(m: THREE.Mesh, f: ReturnType<typeof frameOf>, u: number, z: number, off: number) {
    const s = snap!; m.position.set(f.A.x + f.d.x * u + f.n.x * off - s.L / 2, z, f.A.y + f.d.y * u + f.n.y * off - s.W / 2); m.rotation.y = -Math.atan2(f.d.y, f.d.x);
    return m;
  }
  // A cloud's outline, lying flat: round, hexagon, petal (three lobes), else a rounded square or oblong.
  function cloudGeo(shape: string, w: number, h: number, t: number): THREE.BufferGeometry {
    if (shape === 'round' || shape === 'hex') return new THREE.CylinderGeometry(w / 2, w / 2, t, shape === 'hex' ? 6 : 56);
    if (shape === 'petal') {
      const R = Math.max(w, h) / 2, sh = new THREE.Shape();
      for (let i = 0; i <= 96; i++) { const a = (i / 96) * Math.PI * 2, r = R * (0.8 + 0.2 * Math.cos(3 * a)); if (i) sh.lineTo(r * Math.cos(a), r * Math.sin(a)); else sh.moveTo(r, 0); }
      const g = new THREE.ExtrudeGeometry(sh, { depth: t * 0.6, bevelEnabled: true, bevelThickness: t * 0.2, bevelSize: t * 0.2, bevelSegments: 2, curveSegments: 4 });
      g.rotateX(-Math.PI / 2); g.translate(0, -t / 2, 0);
      return g;
    }
    return new RoundedBoxGeometry(w, t, h, 2, Math.min(0.01, t / 2));
  }
  const scrap = (m: THREE.Object3D) => { if (m.parent) m.parent.remove(m); m.traverse((c: any) => { if (c.isMesh) { c.geometry.dispose(); if (!c.material.userData.shared) c.material.dispose(); } }); };
  function clearProducts(but: ReadonlySet<THREE.Object3D> = new Set()) { drawn.forEach(m => { if (!but.has(m)) scrap(m); }); drawn = []; }
  /* How a piece comes and goes. home: where it belongs. A new one flies in (wall pieces from the room onto their wall,
     ceiling ones down on their wires) and fades in; one the layout moved glides over; one taken away fades out. A flight goes
     by the clock, so a room drawn again while pieces are on their way carries on where it was. */
  interface Home { m: THREE.Mesh; with?: THREE.Mesh; wires: THREE.Mesh[]; pos: THREE.Vector3; on: string; face: string; top: number }
  interface Flight { at: number; ms: number; from: THREE.Vector3; a0: number; s0: number }
  let homes = new Map<string, Home>(), leaving: { h: Home; at: number; to: THREE.Vector3 }[] = [], roseAt = -1e9;
  const flights = new Map<string, Flight>(), idOf = (p: Piece3D) => `${p.item}|${p.idx}`;
  const away = (h: Home, far: number) => { const n = walls[h.on] ? frameOf(h.on).n : null; return n ? h.pos.clone().add(new THREE.Vector3(n.x * far * 0.55, 0, n.y * far * 0.55)) : h.pos.clone().add(new THREE.Vector3(0, far, 0)); };
  // A share of its opacity, on a copy of its material (others share it); its own again once it is all there.
  function seen(m: THREE.Mesh, a: number) {
    const u = m.userData;
    if (a >= 1) { if (u.own) { (m.material as THREE.Material).dispose(); m.material = u.own; m.castShadow = u.cast; delete u.own; } m.visible = true; return; }
    if (!u.own) { u.own = m.material; u.cast = m.castShadow; const c = (m.material as THREE.Material).clone(); c.userData = {}; c.transparent = true; m.material = c; }
    (m.material as THREE.Material).opacity = u.own.opacity * a; m.castShadow = u.cast && a > 0.5; m.visible = a > 0.002;
  }
  function place(h: Home, pos: THREE.Vector3, s: number, a: number) {
    h.m.position.copy(pos); h.m.scale.setScalar(s); seen(h.m, a); if (h.with) seen(h.with, a);
    const H = snap!.H, len = H - (pos.y + h.top * s); // its wires reach the ceiling wherever it is
    h.wires.forEach(w => { w.visible = h.m.visible && len > 0.005; w.scale.y = Math.max(0.001, len / w.userData.len); w.position.y = H - len / 2; });
  }
  function flyAt(k: string, now: number) {
    const f = flights.get(k), h = homes.get(k); if (!f) return;
    const p = h ? clamp01((now - f.at) / f.ms) : 1;
    if (h) place(h, f.from.clone().lerp(h.pos, out5(p)), f.s0 + (1 - f.s0) * out3(p), p >= 1 ? 1 : f.a0 + (1 - f.a0) * out3(Math.min(1, p * 1.6)));
    if (p >= 1) flights.delete(k);
  }
  function land() { flights.forEach(f => { f.at = -1e9; }); [...flights.keys()].forEach(k => flyAt(k, 0)); } // all at once in their places
  function fly(now: number) {
    if (!flights.size && !leaving.length) return false;
    [...flights.keys()].forEach(k => flyAt(k, now));
    leaving = leaving.filter(({ h, at, to }) => {
      const e = out3(clamp01((now - at) / 450)); place(h, h.pos.clone().lerp(to, e * 0.6), 1, Math.min(0.999, 1 - e));
      if (e < 1) return true;
      [h.m, h.with, ...h.wires].forEach(m => { if (m) scrap(m); }); return false;
    });
    return true;
  }
  function drawProducts() {
    const was = homes; homes = new Map();
    if (!snap || !room || !snap.wallsOk) { flights.clear(); return; }
    pieces.forEach(drawPiece);
    const now = performance.now(), fresh = new Map<string, string[]>();
    homes.forEach((h, k) => {
      const o = was.get(k);
      if (!o || o.on !== h.on || o.face !== h.face) { const item = k.slice(0, k.lastIndexOf('|')); flights.delete(k); fresh.set(item, [...(fresh.get(item) || []), k]); }
      else if (o.pos.distanceTo(h.pos) > 0.002) { const f = flights.get(k); flights.set(k, { at: now, ms: 650, from: o.m.position.clone(), a0: f && o.m.userData.own ? clamp01((o.m.material as THREE.Material).opacity / (o.m.userData.own.opacity || 1)) : 1, s0: o.m.scale.x }); }
    });
    // after the walls have risen, or once the pop-up it was chosen in has closed; one more of a product comes at once
    let start = Math.max(now + (was.size ? 60 : 400), roseAt + 1050);
    fresh.forEach(list => {
      const step = Math.min(90, 1300 / list.length);
      list.forEach((k, i) => flights.set(k, { at: start + i * step, ms: 950, from: away(homes.get(k)!, 0.9), a0: 0, s0: 0.92 }));
      start += Math.min(900, list.length * step) + 150;
    });
    if (still) land(); else [...flights.keys()].forEach(k => flyAt(k, now));
    shade();
  }
  // The pieces that are no longer in the list fade out where they were.
  function sendOff(list: Piece3D[]) {
    const stay = new Set(list.filter(p => !p.ghost && p.item != null).map(idOf)), kept = new Set<THREE.Object3D>();
    if (still) return kept;
    const gone = [...homes].filter(([k]) => !stay.has(k)), now = performance.now(), step = Math.min(20, 500 / Math.max(1, gone.length));
    gone.forEach(([k, h], i) => { homes.delete(k); flights.delete(k); [h.m, h.with, ...h.wires].forEach(m => { if (m) { m.userData.info = undefined; m.userData.piece = undefined; kept.add(m); } }); h.pos = h.m.position.clone(); leaving.push({ h, at: now + i * step, to: away(h, 0.5) }); });
    return kept;
  }
  function drawPiece(p: Piece3D) {
      const H = snap!.H, held: Held3D | null = p.item != null && p.idx != null ? { what: 'piece', key: p.key, item: p.item, idx: p.idx } : null;
      const put = (parent: THREE.Object3D, m: THREE.Mesh, info?: string, k?: string) => { m.userData = info ? { k, info, held, piece: p } : { piece: p }; parent.add(m); drawn.push(m); return m; };
      if (p.u0 != null && p.u1 != null && p.z0 != null && p.z1 != null && walls[p.key]) {
        const f = frameOf(p.key), g = walls[p.key], w = p.u1 - p.u0, h = p.z1 - p.z0, u = (p.u0 + p.u1) / 2, z = (p.z0 + p.z1) / 2;
        if (p.ghost) {
          const e = 0.02, t = 0.014;
          put(g, atWall(new THREE.Mesh(new THREE.PlaneGeometry(w - 2 * e, h - 2 * e), GHOST), f, u, z, 0.004));
          [[w - 2 * e, t, 0, h / 2 - e], [w - 2 * e, t, 0, -h / 2 + e], [t, h - 2 * e, -w / 2 + e, 0], [t, h - 2 * e, w / 2 - e, 0]]
            .forEach(([a, b, du, dz]) => put(g, atWall(new THREE.Mesh(new THREE.PlaneGeometry(a, b), GHOST_EDGE), f, u + du, z + dz, 0.006)));
          return;
        }
        const d = Math.max(0.002, p.depth), m = put(g, atWall(new THREE.Mesh(new RoundedBoxGeometry(w, h, d, 2, Math.min(0.005, d / 2)), productMat(p.look, String(p.item), false)), f, u, z, p.gap + d / 2), p.info, p.key);
        m.castShadow = true; m.receiveShadow = true;
        const c = put(g, atWall(new THREE.Mesh(new THREE.PlaneGeometry(w + 0.12, h + 0.12), CONTACT), f, u, z - 0.015, 0.003)); c.renderOrder = 1;
        if (held) homes.set(idOf(p), { m, with: c, wires: [], pos: m.position.clone(), on: p.key, face: `${w.toFixed(3)} ${h.toFixed(3)} ${d} ${p.gap} ${p.look}`, top: 0 });
      } else if (p.x != null && p.z != null && p.w != null && p.h != null) {
        const flat = !p.hung, t = flat ? Math.max(0.004, p.depth) : p.look === 'cloud3d' ? 0.08 : 0.045;
        if (p.ghost) { put(room!, new THREE.Mesh(cloudGeo(flat ? 'square' : p.shape, p.w, p.h, 0.004), GHOST)).position.set(p.x, H - 0.012, p.z); return; }
        const y = flat ? H - p.gap - t / 2 : H - 0.45, m = put(room!, new THREE.Mesh(cloudGeo(flat ? 'square' : p.shape, p.w, p.h, t), productMat(p.look, String(p.item), true)), p.info, 'ceiling'), wires: THREE.Mesh[] = [];
        m.position.set(p.x, y, p.z); m.castShadow = true; m.receiveShadow = true;
        if (!flat) [[1, 1], [-1, 1], [1, -1], [-1, -1]].forEach(([a, b]) => {
          const len = H - (y + t / 2), wire = put(room!, new THREE.Mesh(new THREE.CylinderGeometry(0.003, 0.003, len, 6), WIRE));
          wire.position.set(p.x! + a * p.w! * 0.25, y + t / 2 + len / 2, p.z! + b * p.h! * 0.25); wire.userData.len = len; wires.push(wire);
        });
        if (held) homes.set(idOf(p), { m, wires, pos: m.position.clone(), on: 'ceiling', face: `${p.w} ${p.h} ${t} ${p.gap} ${p.look} ${p.shape}`, top: t / 2 });
      }
  }
  /* ---------- speakers, the listener and the reflection points ---------- */
  let sound: Sound3D | null = null, chosen: string | null = null, heard: THREE.Group | null = null;
  // Labels beside a mark or on a stand: each keeps the first of its places (at, in px from its point) that is free.
  interface Tag { el: HTMLElement; pos: THREE.Vector3; w: number; h: number; at: (w: number, h: number) => [number, number][]; cur: number }
  let tags: Tag[] = [], pointed: string | null = null, over3: THREE.Group | null = null;
  const HEAD = keep(new THREE.MeshStandardMaterial({ color: 0xD8D2C9, roughness: 0.75, envMapIntensity: 0.5 }));
  const line3 = (color: number, opacity: number) => keep(new THREE.LineBasicMaterial({ color, transparent: true, opacity, depthWrite: false }));
  // Seen through whatever is in front: the paths that matter, the one pointed at and the straight sound.
  const band = (color: number, opacity = 1) => keep(new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthTest: false, depthWrite: false, toneMapped: false }));
  const spot = (color: number, opacity: number) => keep(new THREE.MeshBasicMaterial({ color, transparent: true, opacity, side: THREE.DoubleSide, depthWrite: false, toneMapped: false }));
  const FIRST = 0xCC4409, SECOND = 0xF2A900, GREEN = 0x13704A, GREY = 0x6D6962;
  const RAY = line3(GREY, 0.3), RAY_OK = line3(GREEN, 0.5), BOX_LINE = keep(new THREE.LineDashedMaterial({ color: GREY, transparent: true, opacity: 0.34, dashSize: 0.09, gapSize: 0.09, depthWrite: false }));
  const BANDS = { first: band(FIRST), second: band(SECOND), covered: band(GREEN, 0.9), other: band(0x333333, 0.85), unknown: band(0x333333, 0.85) }, DIRECT = band(0x1A1A1A, 0.8);
  const SPOTS = { first: [spot(FIRST, 0.3), spot(FIRST, 0.95)], second: [spot(SECOND, 0.3), spot(SECOND, 0.95)] };
  const marks: Record<string, THREE.SpriteMaterial> = {};
  // The two to treat first are filled and ringed; covered ones green; the rest plain, so the eye goes to the two.
  function markOf(q: Point3D, on: boolean) {
    const text = q.order === 2 ? '' : q.state === 'unknown' ? '?' : String(q.n), key = `${q.order}${q.state}${text}${on ? 'x' : ''}`;
    if (!marks[key]) {
      const N = 128, c = document.createElement('canvas'), g = c.getContext('2d')!; c.width = c.height = N;
      const disc = (r: number, col: string) => { g.fillStyle = col; g.beginPath(); g.arc(N / 2, N / 2, r, 0, Math.PI * 2); g.fill(); };
      const hot = q.state === 'first' ? '#CC4409' : q.state === 'second' ? '#F2A900' : null;
      if (on) disc(63, '#1A1A1A');
      if (q.order === 2) { disc(on ? 54 : 60, '#FFFFFF'); disc(44, q.covered ? '#13704A' : '#6D6962'); }
      else if (hot) { if (!on) disc(63, hot); disc(on ? 55 : 57, '#FFFFFF'); disc(48, hot); }
      else if (q.covered) { disc(on ? 55 : 60, '#FFFFFF'); disc(on ? 48 : 52, '#13704A'); }
      else { if (!on) disc(60, '#6D6962'); disc(54, '#FFFFFF'); }
      g.fillStyle = q.covered || q.state === 'first' ? '#FFFFFF' : '#1A1A1A'; g.font = `700 ${text.length > 1 ? 52 : 66}px Arial, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(text, N / 2, N / 2 + 4);
      const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
      marks[key] = keep(new THREE.SpriteMaterial({ map: t, sizeAttenuation: false, depthTest: false, depthWrite: false, toneMapped: false }));
    }
    return marks[key];
  }
  const pxOf = (q: Point3D, on: boolean) => (q.order === 2 ? 12 : q.state === 'first' ? 34 : q.state === 'second' ? 30 : 22) + (on ? 4 : 0);
  // A mark is so many pixels across whatever the lens and the size of the view.
  const markSize = (px: number) => px / Math.max(1, host.clientHeight) * 2 * Math.tan(camera.fov * Math.PI / 360);
  function sizeMarks() { if (heard) heard.children.forEach(m => { if (m.userData.px) m.scale.setScalar(markSize(m.userData.px)); }); }
  function clearSound() {
    tags = []; pointed = null; over3 = null;
    if (!heard) return;
    if (heard.parent) heard.parent.remove(heard);
    heard.traverse((c: any) => { if (c.isMesh || c.isLine) c.geometry.dispose(); if (c.isCSS2DObject && c.element.parentNode) c.element.parentNode.removeChild(c.element); });
    heard = null;
  }
  // Into the room from the surface a point is on.
  const facing = (k: string): [number, number, number] => (k === 'floor' ? [0, 1, 0] : k === 'ceiling' ? [0, -1, 0] : [frameOf(k).n.x, 0, frameOf(k).n.y]);
  function tube(to: THREE.Group, path: [number, number, number][], mat: THREE.Material, r: number) {
    for (let i = 1; i < path.length; i++) {
      const a = new THREE.Vector3(...path[i - 1]), b = new THREE.Vector3(...path[i]), m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, a.distanceTo(b), 8), mat);
      m.position.copy(a).add(b).multiplyScalar(0.5); m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize()); m.renderOrder = 6; to.add(m);
      if (i > 1 && i < path.length - 1) { const s = new THREE.Mesh(new THREE.SphereGeometry(r * 3, 16, 12), mat); s.position.copy(a); s.renderOrder = 6; to.add(s); } // where it bounced before
    }
  }
  function label(to: THREE.Group, cls: string, text: string, x: number, y: number, z: number, at: Tag['at']) {
    const outer = document.createElement('div'), el = document.createElement('span'); el.className = cls; el.textContent = text; outer.appendChild(el);
    const o = new CSS2DObject(outer); o.position.set(x, y, z); to.add(o); tags.push({ el, pos: o.position, w: 0, h: 0, at, cur: 0 });
  }
  // Round a point, r px clear of it: the four sides first, then the corners, then the same further out.
  const round = (r: number) => (w: number, h: number): [number, number][] => [0, 1, 2].flatMap((k): [number, number][] => { const x = w / 2 + r + k * 16, y = h / 2 + r + k * 16, c = w / 2 + r * 0.6 + k * 14; return [[0, -y], [x, 0], [-x, 0], [0, y], [c, -y], [-c, -y], [c, y], [-c, y]]; });
  /* Puts every label, the walls' names too, where it hides no mark and no other label: the priorities first, then the walls,
     then the speakers and the listener. The place one has is kept while it is free, so nothing jumps as the room turns. */
  function settleTags() {
    if (!heard || !sound || !sound.points.length) return;
    const w2 = host.clientWidth / 2, h2 = host.clientHeight / 2, px = (v: THREE.Vector3): [number, number] => { const q = v.clone().project(camera); return [(q.x + 1) * w2, (1 - q.y) * h2]; };
    const taken: number[][] = [], hits = (b: number[]) => taken.some(t => b[0] < t[2] && b[2] > t[0] && b[1] < t[3] && b[3] > t[1]);
    heard.children.forEach(m => { if (m.userData.px) { const [x, y] = px(m.position), r = m.userData.px / 2 + 1; taken.push([x - r, y - r, x + r, y + r]); } });
    const names = Object.entries(badges).filter(([k]) => k.startsWith('wall')).map(([, b]): Tag => b.userData.tag || (b.userData.tag = { el: b.element, pos: b.position, w: 0, h: 0, cur: 0, at: (w: number, h: number) => [[0, 0], ...round(8)(w, h)] }));
    const isTop = (t: Tag) => t.el.classList.contains('snd-pri');
    [...tags.filter(isTop), ...names, ...tags.filter(t => !isTop(t))].forEach(t => {
      if (!t.w) { t.w = t.el.offsetWidth; t.h = t.el.offsetHeight; if (!t.w) return; }
      const [x, y] = px(t.pos), at = t.at(t.w, t.h), boxOf = (i: number) => [x + at[i][0] - t.w / 2, y + at[i][1] - t.h / 2, x + at[i][0] + t.w / 2, y + at[i][1] + t.h / 2];
      const free = (i: number) => { const b = boxOf(i); return b[0] > 4 && b[1] > 4 && b[2] < w2 * 2 - 4 && b[3] < h2 * 2 - 4 && !hits(b); };
      let ok = free(t.cur);
      if (!ok) { const i = at.findIndex((_, k) => free(k)); ok = i >= 0; t.cur = Math.max(0, i); }
      t.el.style.visibility = ok || isTop(t) ? '' : 'hidden'; // no room for it: the marks matter more
      if (!ok && !isTop(t)) return;
      t.el.style.translate = `${at[t.cur][0].toFixed(1)}px ${at[t.cur][1].toFixed(1)}px`; taken.push(boxOf(t.cur));
    });
  }
  // The path of the point under the pointer, while it is there.
  function pointAt(q: Point3D | null) {
    const id = q ? q.id : null; if (id === pointed) return;
    pointed = id;
    if (over3) { over3.children.forEach((c: any) => c.geometry.dispose()); if (over3.parent) over3.parent.remove(over3); over3 = null; }
    if (q && heard) { over3 = new THREE.Group(); tube(over3, q.path, BANDS[q.state], 0.021); heard.add(over3); }
    wake();
  }
  function drawSound() {
    clearSound(); labels.domElement.classList.remove('has-points');
    if (!sound || !snap || !room || !snap.wallsOk) return;
    const g = heard = new THREE.Group(), you = sound.things.find(q => q.kind === 'listener'); room.add(g);
    sound.things.forEach(q => {
      const o = new THREE.Group(), held: Held3D = { what: 'sound', key: 'floor', id: q.id }, k = `sound:${q.id}`;
      const add = (geo: THREE.BufferGeometry, m: THREE.Material, x: number, y: number, z: number) => { const e = new THREE.Mesh(geo, m); e.position.set(x, y, z); e.castShadow = true; e.receiveShadow = true; e.userData = { k, info: q.name, held }; o.add(e); return e; };
      if (q.kind === 'speaker') { // a small cabinet on a stand, facing the listener
        add(new RoundedBoxGeometry(0.2, 0.32, 0.22, 2, 0.012), DARK, 0, q.y, 0);
        [[-0.05, 0.075], [0.09, 0.034]].forEach(([y, r]) => { const c = new THREE.CylinderGeometry(r, r, 0.012, 28); c.rotateX(Math.PI / 2); add(c, PIPE, 0, q.y + y, 0.112); });
        if (q.y > 0.25) { add(new THREE.CylinderGeometry(0.016, 0.016, q.y - 0.16, 12), FRAME, 0, (q.y - 0.16) / 2, 0); add(new THREE.CylinderGeometry(0.13, 0.13, 0.02, 32), FRAME, 0, 0.012, 0); }
        if (you) o.rotation.y = Math.atan2(you.x - q.x, you.z - q.z);
      } else { // head and shoulders, the ears at the height set
        add(new THREE.SphereGeometry(0.105, 28, 20), HEAD, 0, q.y, 0);
        add(new THREE.CylinderGeometry(0.045, 0.05, 0.1, 18), HEAD, 0, q.y - 0.13, 0);
        add(new RoundedBoxGeometry(0.4, 0.42, 0.2, 5, 0.09), DARK, 0, q.y - 0.38, 0);
        if (q.y > 0.65) add(new THREE.CylinderGeometry(0.018, 0.018, q.y - 0.58, 12), FRAME, 0, (q.y - 0.58) / 2, 0);
        const to = sound!.things.find(x => x.kind === 'speaker'); if (to) o.rotation.y = Math.atan2(to.x - q.x, to.z - q.z);
        add(new THREE.TorusGeometry(0.2, 0.014, 10, 48).rotateX(Math.PI / 2), GLOW, 0, 0.02, 0);
      }
      o.position.set(q.x, 0, q.z); g.add(o);
      label(g, chosen === k ? 'snd-tag on' : 'snd-tag', q.name, q.x, q.y * 0.4, q.z, (w, h) => [[0, 0], ...round(14)(w, h)]); // on its stand, clear of the marks at its own height
    });
    if (sound.points.length) {
      // The whole box in thin lines, so a point on a lowered wall or the open ceiling is seen to be on it.
      const { L, W, H } = snap, box = new THREE.EdgesGeometry(new THREE.BoxGeometry(L, H, W)), edges = new THREE.LineSegments(box, BOX_LINE); edges.computeLineDistances(); edges.position.y = H / 2; g.add(edges);
      // The straight sound every bounce is compared with.
      if (you) sound.points.filter((q, i, all) => all.findIndex(o => String(o.path[0]) === String(q.path[0])) === i).forEach(q => tube(g, [q.path[0], q.path[q.path.length - 1]], DIRECT, 0.009));
    }
    // The two to treat first have their path as a band and their place on the surface; the other 1st ones a faint line; a 2nd
    // one its path only when it is chosen or pointed at, or there would be too many.
    sound.points.forEach(q => {
      const on = chosen === `point:${q.id}`, hot = q.state === 'first' || q.state === 'second';
      if (on || hot) tube(g, q.path, BANDS[q.state], on || q.state === 'first' ? 0.021 : 0.015);
      else if (q.order === 1) g.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(q.path.map(v => new THREE.Vector3(...v))), q.covered ? RAY_OK : RAY));
      if (hot) {
        const [fill, rim] = SPOTS[q.state as 'first' | 'second'], [nx, ny, nz] = facing(q.face), lie = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), new THREE.Vector3(nx, ny, nz));
        [[new THREE.CircleGeometry(0.5, 48), fill], [new THREE.RingGeometry(0.5, 0.53, 48), rim]].forEach(([geo, mat]) => { const m = new THREE.Mesh(geo as THREE.BufferGeometry, mat as THREE.Material); m.quaternion.copy(lie); m.position.set(q.x + nx * 0.03, q.y + ny * 0.03, q.z + nz * 0.03); m.renderOrder = 4; g.add(m); });
        const r = pxOf(q, on) / 2 + 4;
        label(g, `snd-pri is-${q.state}`, q.state === 'first' ? 'Treat first' : '2nd priority', q.x, q.y, q.z, round(r));
      }
      const m = new THREE.Sprite(markOf(q, on)); m.position.set(q.x, q.y, q.z); m.renderOrder = on ? 16 : q.state === 'first' ? 15 : q.state === 'second' ? 14 : 13 - q.order;
      m.userData = { k: `point:${q.id}`, info: q.title, point: q, px: pxOf(q, on) }; g.add(m);
    });
    if (!sound.points.length) Object.values(badges).forEach(b => { b.element.style.translate = b.element.style.visibility = ''; });
    labels.domElement.classList.toggle('has-points', sound.points.length > 0); // the walls by name, since the marks are numbers; no Floor and Ceiling labels, which would lie on the marks
    sizeMarks(); shade();
  }
  function build() {
    clearSound(); drawn = []; leaving = [];   // the old room's products go with it
    const s = snap!, { L, W, H, floorOk, wallsOk } = s, prev = walls;
    if (room) { scene.remove(room); dispose(room); }
    room = new THREE.Group(); walls = {}; badges = {}; glow = null;
    msg.textContent = s.message; size.textContent = s.size;
    // the sun's shadows cover the room closely (sharper, steadier), worked out again for the new room
    const reach = Math.hypot(L, W) / 2 + (wallsOk ? H : 0) * 0.7 + 0.6;
    Object.assign(sun.shadow.camera, { left: -reach, right: reach, top: reach, bottom: -reach });
    sun.shadow.radius = 0.09 * (sun.shadow.camera.far - sun.shadow.camera.near) * SHADOW / (2 * reach); // how wide a shadow's edge is: 9 cm for each metre it falls
    sun.shadow.camera.updateProjectionMatrix(); shade();
    // the model's base (faint until there is a floor), the floor and the ceiling (the ceiling only shows from inside: it faces down)
    const base = new THREE.Mesh(new THREE.BoxGeometry(L + 2 * T + 0.5, 0.15, W + 2 * T + 0.5), new THREE.MeshStandardMaterial({ color: 0xE1DED9, roughness: 0.85, transparent: !floorOk, opacity: floorOk ? 1 : 0.45 }));
    base.position.y = -0.075; base.receiveShadow = true; base.castShadow = floorOk; room.add(base);
    scene.add(room);
    if (!floorOk) return;
    const floor = new THREE.Mesh(tiled(new THREE.PlaneGeometry(L, W), L, W, null, tileOf('floor', s.floor.type)), surface('floor', s.floor.type)); floor.rotation.x = -Math.PI / 2; floor.position.y = 0.002; floor.receiveShadow = true;
    floor.userData = { k: 'floor', info: `Floor · ${s.floor.info}` }; room.add(floor);
    const bf = badge('floor', 'Floor', true); bf.position.set(0, 0.06, 0); badges.floor = bf; room.add(bf);
    patched = []; drawPatches();
    if (!wallsOk) { drawGlow(); drawProducts(); return; }
    const ceil = new THREE.Mesh(tiled(new THREE.PlaneGeometry(L, W), L, W, null, tileOf('ceiling', s.ceiling.type)), surface('ceiling', s.ceiling.type)); ceil.rotation.x = Math.PI / 2; ceil.position.y = H;
    ceil.userData = { k: 'ceiling', info: `Ceiling · ${s.ceiling.info}` }; room.add(ceil);
    [[-L / 4, -W / 4], [L / 4, -W / 4], [-L / 4, W / 4], [L / 4, W / 4]].forEach(([x, z]) => { const d = new THREE.Mesh(new THREE.CircleGeometry(0.09, 24), LAMP); d.rotation.x = Math.PI / 2; d.position.set(x, H - 0.005, z); room!.add(d); });
    const bulb = new THREE.PointLight(0xfff6ec, 3, Math.max(L, W) * 2.4, 1.4); bulb.position.set(0, H * 0.55, 0); room.add(bulb);
    if (!still && s.walls.some(w => !prev[w.key])) roseAt = performance.now();
    s.walls.forEach((w, i) => {
      const g = buildWall(w), o = prev[w.key]; walls[w.key] = g; room!.add(g);
      if (o) { g.scale.y = o.scale.y; g.userData.low = o.userData.low; g.userData.rise = o.userData.rise; } // as far lowered, or risen, as it was
      else if (!still) { g.scale.y = 0.001; g.userData.rise = 100 + i * 160; } // new walls rise from the floor, one after another
      const b = badge(w.key, w.key.slice(4), false); badges[w.key] = b; room!.add(b);
    });
    const bc = badge('ceiling', 'Ceiling', true); bc.position.set(0, H + 0.25, 0); badges.ceiling = bc; room.add(bc);
    drawGlow(); drawProducts(); drawSound();
  }

  /* ---------- the camera: views and glides ---------- */
  interface View { t: THREE.Vector3; r: number; phi: number; theta: number; maxPolar?: number }
  let glide: any = null, lens = LENS;   // lens: the field of view the camera is at, or gliding to
  function viewFor(k: string): View {
    // far enough for the whole room to fit the view whatever its shape: its bounding sphere in the narrower of the
    // vertical and horizontal fields of view
    const s = snap!, H = s.wallsOk ? s.H : 2.7, half = Math.tan(lens * Math.PI / 360), h = Math.max(1, host.clientHeight), vf = 2 * Math.atan(half * Math.max(0.6, 1 - DOCK / h)), hf = 2 * Math.atan(half * camera.aspect);
    const far = 0.5 * Math.hypot(s.L, s.W, H) / Math.sin(Math.min(vf, hf) / 2) * 1.05;
    if (k === 'ceiling' && s.wallsOk) return { t: new THREE.Vector3(0, H * 0.92, 0), r: Math.min(s.L, s.W) * 0.5, phi: 2.2, theta: Math.PI * 0.27, maxPolar: Math.PI * 0.98 };
    if (k === 'floor') return { t: new THREE.Vector3(0, 0, 0), r: far * 0.95, phi: 0.5, theta: Math.PI * 0.27 };
    if (!ENDS[k] || !walls[k]) return { t: new THREE.Vector3(0, H * 0.35, 0), r: far, phi: 0.95, theta: Math.PI * 0.25 };
    const f = frameOf(k);   // stand on the side the wall's inner face looks at, a little to one side
    return { t: new THREE.Vector3(0, H * 0.36, 0), r: far, phi: 1.03, theta: Math.atan2(f.n.x, f.n.y) + 0.42 };
  }
  function glideTo(v: View, ms = 1000, intro = false) {
    if (glide && glide.intro) { ms = Math.max(ms, glide.s + glide.ms - performance.now()); intro = true; } // the opening keeps its pace wherever it is sent
    if (still) ms = 1;
    const from = new THREE.Spherical().setFromVector3(camera.position.clone().sub(controls.target));
    let dth = v.theta - from.theta; while (dth > Math.PI) dth -= 2 * Math.PI; while (dth < -Math.PI) dth += 2 * Math.PI;
    glide = { s: performance.now(), ms, t0: controls.target.clone(), t1: v.t, r0: from.radius, r1: v.r, p0: from.phi, p1: v.phi, th0: from.theta, th1: from.theta + dth, maxPolar: v.maxPolar || Math.PI * 0.49, f0: camera.fov, f1: lens, intro };
    controls.maxPolarAngle = Math.PI * 0.98; controls.minDistance = 0.4;
    wake();
  }
  function tour() {
    if (still) return;
    const sph = new THREE.Spherical().setFromVector3(camera.position.clone().sub(controls.target));
    glide = { s: performance.now(), ms: 14000, t0: controls.target.clone(), t1: controls.target.clone(), r0: sph.radius, r1: sph.radius, p0: sph.phi, p1: sph.phi, th0: sph.theta, th1: sph.theta + 2 * Math.PI, maxPolar: controls.maxPolarAngle, linear: true, f0: camera.fov, f1: camera.fov };
    wake();
  }
  // Where the camera is, or is on its way to: a button pressed twice goes twice as far.
  function going() {
    if (glide && !glide.linear) return { t: glide.t1.clone() as THREE.Vector3, r: glide.r1 as number, phi: glide.p1 as number, theta: glide.th1 as number, maxPolar: glide.maxPolar as number };
    const s = new THREE.Spherical().setFromVector3(camera.position.clone().sub(controls.target));
    return { t: controls.target.clone(), r: s.radius, phi: s.phi, theta: s.theta, maxPolar: controls.maxPolarAngle };
  }
  const AROUND = ['wall1', 'wall2', 'wall3', 'wall4'];   // clockwise from above
  // The wall being looked at, and whether that is from inside the room.
  function looking() {
    const g = going(), dx = -Math.sin(g.theta), dz = -Math.cos(g.theta), at = g.t.clone().add(new THREE.Vector3().setFromSpherical(new THREE.Spherical(g.r, g.phi, g.theta))), s = snap!;
    const face = (k: string) => -(frameOf(k).n.x * dx + frameOf(k).n.y * dz);
    return { i: AROUND.reduce((b, k, i) => (face(k) > face(AROUND[b]) ? i : b), 0), inside: Math.abs(at.x) < s.L / 2 && Math.abs(at.z) < s.W / 2 && at.y < s.H };
  }
  // A drag, a wheel turn or a touch takes over from any glide or tour at once.
  const stopGlide = () => { if (glide) { controls.maxPolarAngle = glide.maxPolar; controls.minDistance = glide.maxPolar > 2 ? 0.4 : 1.2; glide = null; } };
  controls.addEventListener('start', () => { dragging = true; clearTimeout(settle); stopGlide(); });
  controls.addEventListener('end', () => { dragging = false; });
  controls.addEventListener('change', () => wake());

  /* ---------- moving a door, a window or a piece ----------
     Pressed on one, it follows the pointer along the walls that are standing (or the ceiling) to the nearest place it fits,
     as the screen says (moves.to); let go, that place is kept. Pressed anywhere else, the room turns as always. */
  let grab: { h: Held3D; du: number; dz: number; from: [number, number]; id: number; at: Spot3D | null; moved: boolean; start: Snapshot; list: Piece3D[]; heard: Sound3D | null } | null = null;
  const sizeOf = (h: Held3D) => {
    if (h.what === 'sound') { const q = sound && sound.things.find(x => x.id === h.id); return q ? { u: q.x, z: q.z, w: 0 } : null; }
    if (h.what === 'piece') { const p = pieces.find(q => !q.ghost && q.item === h.item && q.idx === h.idx); return p ? { u: p.u0 ?? p.x!, z: p.z0 ?? p.z!, w: p.u1 != null ? p.u1 - p.u0! : 0 } : null; }
    if (h.key === 'floor' || h.key === 'ceiling') { const p = snap!.patches.find(q => q.key === h.key && q.id === h.id); return p ? { u: p.x, z: p.z, w: 0 } : null; }
    const w = snap!.walls.find(q => q.key === h.key);
    if (h.what === 'thing') { const t = w && (w.things.find(q => q.id === h.id) || w.parts.map(q => ({ ...q, z0: 0 })).find(q => `sec:${q.id}` === h.id)), l = frameOf(h.key).len; return t ? { u: t.f0 * l, z: t.z0, w: (t.f1 - t.f0) * l } : null; }
    const o = w && w.ops.find(q => q.id === h.id && q.n === h.n), len = frameOf(h.key).len;
    return o ? { u: o.f0 * len, z: o.z0, w: (o.f1 - o.f0) * len } : null;
  };
  // Where the pointer meets a surface: on the ceiling's plane, on the standing wall it is over, else level with the wall it is on.
  function over(ev: PointerEvent, h: Held3D): { key: string; u: number; z: number } | null {
    aim(ev);
    const s = snap!, o = ray.ray.origin, d = ray.ray.direction;
    if (h.key === 'ceiling' || h.key === 'floor') {
      const p = h.what === 'piece' && pieces.find(q => q.item === h.item && q.idx === h.idx), y = h.what === 'sound' ? (sound && sound.things.find(q => q.id === h.id) || { y: 0 }).y : h.key === 'floor' ? 0 : p && p.hung ? s.H - 0.45 : s.H, t = (y - o.y) / d.y;
      return Number.isFinite(t) && t > 0 ? { key: h.key, u: o.x + d.x * t, z: o.z + d.z * t } : null;
    }
    const cross = (k: string) => {
      const f = frameOf(k), nx = f.n.x, nz = f.n.y, px = f.A.x - s.L / 2, pz = f.A.y - s.W / 2, dn = d.x * nx + d.z * nz;
      if (dn > -1e-4 || walls[k].userData.low) return null;
      const t = ((px - o.x) * nx + (pz - o.z) * nz) / dn;
      return t > 0 ? { key: k, u: (o.x + d.x * t - px) * f.d.x + (o.z + d.z * t - pz) * f.d.y, z: o.y + d.y * t, len: f.len } : null;
    };
    const all = Object.keys(walls).map(cross).filter(Boolean) as { key: string; u: number; z: number; len: number }[];
    const cur = grab && grab.at ? grab.at.key : h.key;
    return all.find(q => q.u >= 0 && q.u <= q.len && q.z >= -0.05 && q.z <= s.H + 0.05) || all.find(q => q.key === cur) || null;
  }
  // Draws what is held at a place: a piece by itself; anything else as the room with it there (its walls drawn again).
  function rebuildWall(k: string) {
    const w = snap!.walls.find(q => q.key === k), old = walls[k]; if (!w || !old || !room) return;
    const g = buildWall(w); g.scale.y = old.scale.y; g.userData.low = old.userData.low; g.userData.rise = old.userData.rise;
    drawn.filter(m => m.parent === old).forEach(m => g.add(m));
    if (glow && glow.parent === old) { old.remove(glow); g.add(glow); }
    room.remove(old); dispose(old); walls[k] = g; room.add(g);
  }
  function showAt(h: Held3D, at: Spot3D) {
    const g = grab!;
    if (h.what === 'sound') { if (at.sound) { sound = at.sound; drawSound(); } return; }
    if (h.what === 'piece') {
      const p = g.list.find(q => !q.ghost && q.item === h.item && q.idx === h.idx); if (!p) return;
      const out = drawn.filter(m => { const q = m.userData.piece as Piece3D | undefined; return !!q && !q.ghost && q.item === h.item && q.idx === h.idx; });
      out.forEach(m => { if (m.parent) m.parent.remove(m); m.traverse((c: any) => { if (c.isMesh) c.geometry.dispose(); }); });
      drawn = drawn.filter(m => !out.includes(m));
      drawPiece(at.key === 'ceiling' ? { ...p, x: at.u, z: at.z } : { ...p, key: at.key, u0: at.u, u1: at.u + (p.u1! - p.u0!), z0: at.z, z1: at.z + (p.z1! - p.z0!) });
    } else if (at.snap) {
      const was = g.at ? g.at.key : h.key;
      snap = at.snap;
      if (walls[h.key]) new Set([h.key, was, at.key]).forEach(rebuildWall); else drawPatches();
    }
    shade();
  }
  function letGo(keep: boolean) {
    const g = grab; if (!g) return;
    grab = null; controls.enabled = true; cv.style.cursor = 'grab'; tip.classList.remove('show');
    if (cv.hasPointerCapture(g.id)) cv.releasePointerCapture(g.id);
    if (!g.moved) return;
    snap = g.start; sound = g.heard; // what is drawn is the screen's again: it hands over the room with the new place in it
    if (keep && g.at) { if (g.h.what !== 'piece' && g.h.what !== 'sound') sig = ''; moves!.drop(g.h, g.at); }
    if (!keep || !g.at) { build(); wake(); }
  }

  /* ---------- pointing at the room ---------- */
  const ray = new THREE.Raycaster(), ptr = new THREE.Vector2(), cv = renderer.domElement;
  let downAt: [number, number, number] | null = null;
  function aim(ev: { clientX: number; clientY: number }) { const b = cv.getBoundingClientRect(); ptr.set(((ev.clientX - b.left) / b.width) * 2 - 1, -((ev.clientY - b.top) / b.height) * 2 + 1); ray.setFromCamera(ptr, camera); }
  function hit(ev: { clientX: number; clientY: number }) {
    aim(ev);
    const hits = room ? ray.intersectObjects(room.children, true).filter(h => h.object.userData && h.object.userData.info && h.object.visible) : [];
    return hits.find(h => h.object.userData.px) || hits[0] || null; // a reflection point's mark lies on its surface: the mark first
  }
  // The door, window or piece under the pointer, if it can be moved (one on a lowered wall cannot: turn the room first).
  const holdable = (h: THREE.Intersection | null): Held3D | null => {
    const held = h && moves ? h.object.userData.held as Held3D | undefined : null;
    return held && (held.key === 'ceiling' || !(walls[held.key] && walls[held.key].userData.low)) && moves!.can(held) ? held : null;
  };
  // What the tooltip says of a reflection point: its name, its facts and why it is, or is not, one to treat.
  function tipOf(q: Point3D) {
    const add = (to: HTMLElement, tag: string, text: string, cls = '') => { const e = document.createElement(tag); e.textContent = text; if (cls) e.className = cls; to.appendChild(e); return e; };
    tip.textContent = ''; add(tip, 'b', q.title);
    const dl = add(tip, 'dl', ''); q.facts.forEach(([k, v]) => { add(dl, 'dt', k); add(dl, 'dd', v, k === 'Priority' ? `is-${q.state}` : ''); });
    add(tip, 'p', q.why);
  }
  let told = '';
  const showTip = (ev: PointerEvent, text: string, q?: Point3D) => {
    const b = host.getBoundingClientRect(), key = q ? `${q.id}|${q.facts}|${q.why}` : '';
    if (!q) tip.textContent = text; else if (key !== told) tipOf(q);
    told = key; tip.classList.toggle('is-point', !!q);
    const x = ev.clientX - b.left, y = ev.clientY - b.top, w = tip.offsetWidth, h = tip.offsetHeight;
    // beside the pointer; a point's tells more, so it goes to the other side, or up, where it would leave the drawing
    tip.style.left = `${Math.max(6, q && x + 18 + w > b.width - 6 ? x - w - 18 : Math.min(x + (q ? 18 : 14), b.width - w - 6))}px`; tip.style.top = `${q ? Math.max(6, Math.min(y - 20, b.height - h - 6)) : y + 12}px`; tip.classList.add('show');
  };
  const onGrab = (ev: PointerEvent) => {
    if (grab || ev.button !== 0 || !snap) return;
    const h = holdable(hit(ev)); if (!h) return;
    const s = sizeOf(h), p = s && over(ev, h); if (!s || !p) return;
    land(); controls.enabled = false; stopGlide(); clearTimeout(settle); cv.setPointerCapture(ev.pointerId);
    grab = { h, du: p.u - s.u, dz: p.z - s.z, from: [ev.clientX, ev.clientY], id: ev.pointerId, at: null, moved: false, start: snap, list: pieces.slice(), heard: sound };
  };
  const onDrag = (ev: PointerEvent) => {
    const g = grab!;
    if (ev.pointerId !== g.id) return;
    if (!g.moved && Math.hypot(ev.clientX - g.from[0], ev.clientY - g.from[1]) < 5) return;
    g.moved = true; cv.style.cursor = 'grabbing';
    const p = over(ev, g.h), at = p && moves!.to(g.h, p.key, p.u - g.du, p.z - g.dz);
    if (at) { const c = g.at; if (!c || c.key !== at.key || c.u !== at.u || c.z !== at.z) { showAt(g.h, at); g.at = at; } showTip(ev, at.say); }
    else if (g.at) showTip(ev, g.at.say);
  };
  // A finger on something that moves drags it; anywhere else it scrolls the page or turns the room as before.
  const onTouch = (ev: TouchEvent) => { if (ev.touches.length === 1 && holdable(hit(ev.touches[0]))) ev.preventDefault(); };
  const onKey = (ev: KeyboardEvent) => { if (grab && ev.key === 'Escape') { ev.stopPropagation(); letGo(false); } };
  const point = (item: string | null) => { if (item !== hot) { hot = item; wake(); } };   // the product under the pointer lights up (see glowing)
  const onMove = (ev: PointerEvent) => {
    if (grab) { onDrag(ev); return; }
    if (ev.buttons) { tip.classList.remove('show'); pointAt(null); point(null); return; }   // turning the view: no tooltip
    const h = hit(ev), m = holdable(h), q = h ? h.object.userData.point as Point3D | undefined : undefined; pointAt(q || null);
    point(h && h.object.userData.piece ? String(h.object.userData.piece.item) : null);
    if (h) { showTip(ev, m ? `${h.object.userData.info} · drag to move` : h.object.userData.info, q); cv.style.cursor = m ? 'move' : 'pointer'; }
    else { tip.classList.remove('show'); cv.style.cursor = 'grab'; }
  };
  const onLeave = () => { tip.classList.remove('show'); pointAt(null); point(null); };
  const onDown = (ev: PointerEvent) => { downAt = [ev.clientX, ev.clientY, performance.now()]; hint.classList.add('gone'); stopGlide(); };
  // A tap: pressed and let go within 6 px and 450 ms (anything longer or further is turning the room, never a tap).
  const onUp = (ev: PointerEvent) => {
    if (grab) { const moved = grab.moved; letGo(true); if (moved) { downAt = null; return; } }
    const d = downAt; downAt = null;
    if (!d || Math.hypot(ev.clientX - d[0], ev.clientY - d[1]) > 6 || performance.now() - d[2] > 450) return;
    const h = hit(ev); onPick(h && h.object.userData.k ? h.object.userData.k : null, !!h && !h.object.userData.piece);
  };
  const onCancel = () => { downAt = null; letGo(false); };   // the page took the touch to scroll
  if (moves) { cv.addEventListener('pointerdown', onGrab, true); cv.addEventListener('touchstart', onTouch, { passive: false }); window.addEventListener('keydown', onKey, true); }   // onGrab: before the camera's own
  cv.addEventListener('pointermove', onMove); cv.addEventListener('pointerleave', onLeave); cv.addEventListener('pointerdown', onDown); cv.addEventListener('pointerup', onUp); cv.addEventListener('pointercancel', onCancel);

  /* ---------- size and frames: drawn while something moves, then at rest ---------- */
  function resize() {
    const w = host.clientWidth, h = host.clientHeight; if (!w || !h) return;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2)); renderer.setSize(w, h, false); labels.setSize(w, h); camera.aspect = w / h; camera.setViewOffset(w, h, 0, DOCK / 2, w, h); sizeMarks(); wake(); }
  const ro = new ResizeObserver(resize); ro.observe(host);
  const clock = new THREE.Clock();
  let raf = 0, quiet = 0, shownYet = false, began = 0;
  function shade() { renderer.shadowMap.needsUpdate = true; wake(); }
  // The product pointed at glows softly; ceiling products are seen through from above, solid from below.
  function glowing(dt: number) {
    let busy = false;
    lit.forEach((l, item) => {
      const want = hot === item ? 1 : 0; if (l.level === want) return;
      const next = l.level + (want - l.level) * Math.min(1, dt * (still ? 60 : 10)); l.level = Math.abs(want - next) < 0.004 ? want : next; busy = true;
      l.mats.forEach(m => { m.emissiveIntensity = l.level * 0.2; });
    });
    const clear = camera.position.y > snap!.H + 0.2 ? 0.55 : 1;
    above.forEach(m => {
      if (m.opacity === clear) return;
      m.opacity = Math.abs(m.opacity - clear) < 0.005 || still ? clear : m.opacity + (clear - m.opacity) * Math.min(1, dt * 7); m.depthWrite = m.opacity > 0.95; busy = true;
    });
    return busy;
  }
  function wake() { quiet = 0; if (!raf) { clock.getDelta(); raf = requestAnimationFrame(frame); } }
  /* The first drawing of a room makes its shaders and textures, which can take a second. It is done once, unseen, and the
     opening (camera, walls, products) starts after it, so nothing of it is missed. */
  function prepare() {
    const t0 = performance.now(); shownYet = true;
    renderer.compile(scene, camera); renderer.render(scene, camera);
    const late = performance.now() - Math.min(t0, began); clock.getDelta();
    if (glide) glide.s += late; if (roseAt > 0) roseAt += late; flights.forEach(f => { f.at += late; });
    requestAnimationFrame(() => host.classList.add('is-drawn'));   // it fades in once there is something to see
  }
  function frame() {
    raf = 0;
    if (!snap) return;
    if (!shownYet) prepare();
    const now = performance.now(), dt = Math.min(clock.getDelta(), 0.05);
    let busy = false;
    if (glide) {
      busy = true;
      const p = Math.min(1, (now - glide.s) / glide.ms), e = glide.linear ? p : out5(p);   // off at once, a soft landing
      if (glide.f0 !== glide.f1) { camera.fov = glide.f0 + (glide.f1 - glide.f0) * e; camera.updateProjectionMatrix(); sizeMarks(); }
      controls.target.lerpVectors(glide.t0, glide.t1, e);
      const sp = new THREE.Spherical(glide.r0 + (glide.r1 - glide.r0) * e, glide.p0 + (glide.p1 - glide.p0) * e, glide.th0 + (glide.th1 - glide.th0) * e);
      camera.position.copy(controls.target).add(new THREE.Vector3().setFromSpherical(sp)); camera.lookAt(controls.target);
      if (p >= 1) { controls.maxPolarAngle = glide.maxPolar; controls.minDistance = glide.maxPolar > 2 ? 0.4 : 1.2; glide = null; }
    } else if (controls.update()) busy = true;
    // walls between the camera and the room lower themselves; from inside, every wall stands. A wall lowers once the
    // camera is clearly outside it and rises once clearly inside (0.5 m either way), so it never flicks at a corner.
    const { L, W, H } = snap, cx = camera.position.x + L / 2, cy = camera.position.z + W / 2;
    const inside = cx > 0 && cx < L && cy > 0 && cy < W && camera.position.y < H;
    Object.values(walls).forEach(g => {
      const { A, d, n, len } = g.userData, mx = A.x + d.x * len / 2, my = A.y + d.y * len / 2, out = (mx - cx) * n.x + (my - cy) * n.y;
      g.userData.low = !inside && (g.userData.low == null ? out > 0 : g.userData.low ? out > -0.5 : out > 0.5);
      const target = g.userData.low ? CUT : 1, step = (target - g.scale.y) * (still ? 1 : Math.min(1, dt * 7));
      if (g.userData.rise != null) {   // the room building itself up: it waits its turn, then rises from the floor
        const p = clamp01((now - roseAt - g.userData.rise) / 800); g.scale.y = Math.max(0.001, out3(p) * target); busy = true; renderer.shadowMap.needsUpdate = true;
        if (p >= 1) g.userData.rise = undefined;
      } else if (Math.abs(target - g.scale.y) > 0.002) { g.scale.y += step; busy = true; renderer.shadowMap.needsUpdate = true; } else if (g.scale.y !== target) { g.scale.y = target; renderer.shadowMap.needsUpdate = true; }
      const b = badges[g.userData.k]; if (b) b.position.set(mx - L / 2 + n.x * 0.05, g.scale.y * H + 0.22, my - W / 2 + n.y * 0.05);
    });
    if (fly(now)) { busy = true; renderer.shadowMap.needsUpdate = true; }
    if (glowing(dt)) busy = true;
    renderer.render(scene, camera); labels.render(scene, camera); settleTags();
    // a few more frames after the last movement, so damping settles
    if (busy) quiet = 0; else quiet++;
    // one loop only: controls.update() above may already have asked for the next frame (its 'change' wakes the view)
    if (quiet < 10 && !raf) raf = requestAnimationFrame(frame);
  }

  /* ---------- talking to the screen ---------- */
  let first = true;
  const api: Room3D = {
    update(s: Snapshot) {
      if (grab) return;   // something is being moved: what is let go of is handed over then
      const sg = JSON.stringify(s);
      if (sg === sig) return;
      sig = sg; snap = s; build(); wake();
      const key = `${s.floorOk}${s.wallsOk}`, span = Math.max(s.L, s.W) * 1.3 + s.H * 0.85;
      if (first) {   // the opening shot: from further out, gliding to the surface being edited
        first = false; began = performance.now(); lastKey = key; lastSpan = span;
        resize();   // the view's own shape first: the framing depends on it
        const v = viewFor(sel), side = start || v, start0 = new THREE.Spherical(v.r * 1.22, Math.max(0.25, side.phi - 0.18), side.theta + 0.55);   // further out and a little round
        controls.target.copy(v.t); camera.position.copy(v.t).add(new THREE.Vector3().setFromSpherical(start0)); camera.lookAt(v.t);
        glideTo(Object.assign(v, start || {}), 2600, true);   // to the side it was left at, if it was
      } else if (key !== lastKey || Math.abs(span - lastSpan) / lastSpan > 0.15) {
        // the room grew or shrank enough to need re-framing: once the typing has paused, unless the user is turning it
        lastKey = key; lastSpan = span; clearTimeout(settle);
        settle = window.setTimeout(() => { if (!dragging) glideTo(viewFor(sel), 1000); }, 900);
      }
    },
    mark(k: string) { if (k === sel) return; sel = k; if (snap) { drawGlow(); wake(); } },
    focus(k: string) { if (snap) { lens = LENS; glideTo(viewFor(k), 1000); } },
    // A quarter round the room; standing in it, to the next wall on that side.
    orbit(dir: number) { if (!snap) return; if (looking().inside) { api.eye(dir); return; } const g = going(); glideTo({ ...g, theta: g.theta + dir * Math.PI / 2 }, 800); },
    zoom(f: number) { if (!snap) return; const g = going(), inside = looking().inside; glideTo({ ...g, r: Math.min(40, Math.max(inside ? 0.6 : 1.2, g.r * f)) }, 500); },
    // Standing in the room at eye level, looking at the wall faced now; from inside, at the next one.
    eye(turn = 1) { if (!snap || !snap.wallsOk) return; const l = looking(); api.view('eye', AROUND[(l.i + (l.inside ? turn : 0) + 4) % 4]); },
    reset() { if (snap) { lens = LENS; glideTo(viewFor('overview'), 800); } },
    tour,
    products(list: Piece3D[]) { if (grab) return; pieces = list; if (snap && room) { clearProducts(sendOff(list)); drawProducts(); wake(); } },
    sound(s: Sound3D | null, picked: string | null) { if (grab) return; sound = s; chosen = picked; if (snap && room) { drawSound(); wake(); } },
    /* The Treatment step's views: the whole room as Room Setup shows it (from: the side it was left at; else as it opens
       there), turned to wall k only when every wall the product is on would be lowered from that side; a wall from a little above and to one side, with a wider lens so the
       pieces read; or standing in the room at eye level (1.6 m) by the wall opposite, with a wider lens still, as a person
       sees it. */
    view(v: View3D, k?: string, from?: Angle3D | null, on: string[] = []) {
      if (!snap) return;
      lens = v === 'eye' ? 58 : v === 'wall' ? 44 : LENS;
      if (v === 'overview' || !k || !walls[k]) {
        const w = Object.assign(viewFor('wall1'), from || {});
        const stands = (q: string) => { const n = frameOf(q).n; return Math.sin(w.theta) * n.x + Math.cos(w.theta) * n.y > 0.15; };
        if (k && on.length && !on.some(stands)) w.theta = viewFor(k).theta;
        glideTo(w, 1100); return;
      }
      const s = snap, f = frameOf(k), mx = f.A.x + f.d.x * f.len / 2 - s.L / 2, mz = f.A.y + f.d.y * f.len / 2 - s.W / 2, depth = Math.abs(f.n.x) > 0.5 ? s.L : s.W;
      const vf = lens * Math.PI / 180, hf = 2 * Math.atan(Math.tan(vf / 2) * camera.aspect), fit = Math.max(f.len / 2 / Math.tan(hf / 2), s.H / 2 / Math.tan(vf / 2)) * 1.08;
      const eye = v === 'eye', dist = eye ? depth * 0.96 : fit * 1.12, side = eye ? 0 : 0.22, th = eye ? 1.5 : s.H * 0.45, ch = eye ? 1.6 : s.H * 1.15;
      const nx = f.n.x * Math.cos(side) - f.n.y * Math.sin(side), ny = f.n.x * Math.sin(side) + f.n.y * Math.cos(side);
      const t = new THREE.Vector3(mx, th, mz), sph = new THREE.Spherical().setFromVector3(new THREE.Vector3(mx + nx * dist, ch, mz + ny * dist).sub(t));
      glideTo({ t, r: sph.radius, phi: sph.phi, theta: sph.theta, maxPolar: Math.PI * (eye ? 0.98 : 0.49) }, 1100);
    },
    // The side the room is seen from now (or once a glide ends); none from inside or below.
    angle() {
      if (!snap) return null;
      const s = new THREE.Spherical().setFromVector3(camera.position.clone().sub(controls.target)), phi = glide ? glide.p1 : s.phi;
      return phi > Math.PI / 2 ? null : { theta: glide ? glide.th1 : s.theta, phi: Math.min(1.2, Math.max(0.75, phi)) };
    },
    dispose() {
      if (raf) cancelAnimationFrame(raf); raf = 0; snap = null;   // nothing more is drawn
      clearTimeout(settle); ro.disconnect(); controls.dispose();
      cv.removeEventListener('pointerdown', onGrab, true); cv.removeEventListener('touchstart', onTouch); window.removeEventListener('keydown', onKey, true);
      cv.removeEventListener('pointermove', onMove); cv.removeEventListener('pointerleave', onLeave); cv.removeEventListener('pointerdown', onDown); cv.removeEventListener('pointerup', onUp); cv.removeEventListener('pointercancel', onCancel);
      leaving.forEach(({ h }) => [h.m, h.with, ...h.wires].forEach(m => { if (m) scrap(m); }));
      clearProducts(); clearSound(); [SHADE, CONTACT].forEach(m => { if (m.map) m.map.dispose(); m.dispose(); });
      if (room) dispose(room);
      Object.values(marks).forEach(m => { if (m.map) m.map.dispose(); m.dispose(); });
      Object.values(cache).forEach(t => t.dispose()); [...Object.values(mats), BLANK, FRAME, WHITE, LEAF, PANE, GLOW, LAMP, GHOST, GHOST_EDGE, WIRE, DARK, SCREEN, PIPE, HEAD, RAY, RAY_OK, BOX_LINE].forEach(m => m.dispose()); env.dispose(); pmrem.dispose();
      renderer.dispose(); renderer.forceContextLoss();
      host.innerHTML = ''; host.classList.remove('is-drawn');
    },
  };
  return api;
}
/* eslint-enable @typescript-eslint/no-explicit-any */
