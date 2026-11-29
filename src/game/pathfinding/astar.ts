import { traversable } from "../../simulation/engine/topology";
import { type Point, COLS, ROWS } from "../maps/venue";
export const cellKey = (p: Point) => p.y * COLS + p.x;
const distance = (a: Point, b: Point) =>
  Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
class Heap {
  items: { key: number; f: number }[] = [];
  push(v: { key: number; f: number }) {
    const a = this.items;
    a.push(v);
    let i = a.length - 1;
    while (i) {
      const p = (i - 1) >> 1;
      if (a[p].f <= v.f) break;
      a[i] = a[p];
      i = p;
    }
    a[i] = v;
  }
  pop() {
    const a = this.items,
      top = a[0],
      last = a.pop()!;
    if (a.length) {
      let i = 0;
      while (i * 2 + 1 < a.length) {
        let j = i * 2 + 1;
        if (j + 1 < a.length && a[j + 1].f < a[j].f) j++;
        if (a[j].f >= last.f) break;
        a[i] = a[j];
        i = j;
      }
      a[i] = last;
    }
    return top;
  }
}
export function findPath(
  start: Point,
  goal: Point,
  blocked: ReadonlySet<number> = new Set(),
  layout: "standard" | "narrow" = "standard",
  dynamic: ReadonlySet<number> = new Set(),
): Point[] {
  const allowed = (p: Point) => traversable(p, layout, dynamic);
  if (!allowed(start) || !allowed(goal)) return [];
  const s = cellKey(start),
    end = cellKey(goal),
    open = new Heap(),
    cost = new Map<number, number>([[s, 0]]),
    parent = new Map<number, number>(),
    closed = new Set<number>();
  open.push({ key: s, f: distance(start, goal) });
  while (open.items.length) {
    const cur = open.pop().key;
    if (closed.has(cur)) continue;
    if (cur === end) {
      const path: Point[] = [];
      let p = cur;
      while (p !== s) {
        path.push({ x: p % COLS, y: Math.floor(p / COLS) });
        p = parent.get(p)!;
      }
      return path.reverse();
    }
    closed.add(cur);
    const p = { x: cur % COLS, y: Math.floor(cur / COLS) };
    for (const n of [
      { x: p.x + 1, y: p.y },
      { x: p.x, y: p.y - 1 },
      { x: p.x, y: p.y + 1 },
      { x: p.x - 1, y: p.y },
    ]) {
      const k = cellKey(n);
      if (
        n.x < 0 ||
        n.x >= COLS ||
        n.y < 0 ||
        n.y >= ROWS ||
        !allowed(n) ||
        (blocked.has(k) && k !== end) ||
        closed.has(k)
      )
        continue;
      const c = cost.get(cur)! + 1;
      if (c < (cost.get(k) ?? Infinity)) {
        cost.set(k, c);
        parent.set(k, cur);
        open.push({ key: k, f: c + distance(n, goal) });
      }
    }
  }
  return [];
}
