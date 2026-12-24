export interface Wall {
  x1: number; y1: number; x2: number; y2: number;
  /** fixed wall (default), a barricade that may be moved, or a closed gate that may be opened. */
  kind?: "fixed" | "barricade" | "gate";
  name?: string;
  /** gates only: standing open, so people can walk through. A gate without this is shut. */
  open?: boolean;
  /** who is responsible: a name or role, never a phone number */
  owner?: string;
}
export interface Rect { x: number; y: number; w: number; h: number }
export interface Spawn extends Rect { count: number }
/** A stall: a solid box with real size that may be moved or removed. */
export interface Stall extends Rect { name?: string; owner?: string }
/** All lengths in metres. */
export interface Layout {
  width: number; height: number;
  walls: Wall[]; exits: Rect[]; spawns: Spawn[]; stalls?: Stall[];
}
/** Collision-free speed model (Tordeux, Chraibi & Seyfried 2016) parameters. */
export interface Params {
  v0: number;        // mean free walking speed, m/s
  v0sd: number;      // spread of free speed between people
  T: number;         // following time gap, s
  l: number;         // body spacing at standstill, m
  a: number;         // neighbour repulsion strength
  D: number;         // neighbour repulsion range, m
  wallGap: number;   // closest a body centre gets to a wall, m
  tau: number;       // direction smoothing time, s
}
