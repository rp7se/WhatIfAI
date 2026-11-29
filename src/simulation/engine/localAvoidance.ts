import type { Agent } from "../../types/simulation";
import type { Point } from "../../game/maps/venue";
import { cellKey } from "../../game/pathfinding/astar";
/** Local occupancy is separate from global A*. No physical-force/ORCA claims. */
export class OccupancyIndex {
  readonly occupied: Set<number>;
  readonly byCell: Map<number, Agent>;
  constructor(agents: Agent[]) {
    this.byCell = new Map(
      agents
        .filter((a) => a.state !== "pending")
        .map((a) => [cellKey(a.position), a]),
    );
    this.occupied = new Set(this.byCell.keys());
  }
  neighbours(p: Point, radius = 1) {
    const result: Agent[] = [];
    for (let y = p.y - radius; y <= p.y + radius; y++)
      for (let x = p.x - radius; x <= p.x + radius; x++) {
        const a = this.byCell.get(cellKey({ x, y }));
        if (a) result.push(a);
      }
    return result;
  }
}
export function yieldLocalSpace(
  agents: Agent[],
  requester: Agent,
  start: Point,
  occupied: Set<number>,
  moved: Set<string>,
  allowed: (p: Point) => boolean,
) {
  const byCell = new Map(
    agents
      .filter((a) => a.state !== "pending")
      .map((a) => [cellKey(a.position), a]),
  );
  const frontier: Point[][] = [[start]],
    seen = new Set([cellKey(requester.position), cellKey(start)]);
  let found: Point[] | undefined;
  for (let head = 0; head < frontier.length; head++) {
    const path = frontier[head],
      p = path.at(-1)!;
    if (!occupied.has(cellKey(p))) {
      found = path;
      break;
    }
    const a = byCell.get(cellKey(p));
    if (
      !a ||
      a.role !== "attendee" ||
      a.state === "service" ||
      moved.has(a.id) ||
      path.length > 8
    )
      continue;
    for (const n of [
      { x: p.x + 1, y: p.y },
      { x: p.x, y: p.y + 1 },
      { x: p.x, y: p.y - 1 },
      { x: p.x - 1, y: p.y },
    ]) {
      const k = cellKey(n);
      if (seen.has(k) || !allowed(n)) continue;
      seen.add(k);
      frontier.push([...path, n]);
    }
  }
  if (!found) return false;
  for (let i = found.length - 2; i >= 0; i--) {
    const from = found[i],
      to = found[i + 1],
      a = byCell.get(cellKey(from))!;
    occupied.delete(cellKey(from));
    occupied.add(cellKey(to));
    a.previous = { ...a.position };
    a.position = { ...to };
    a.zone = agentsZone(to);
    a.direction =
      to.x > from.x
        ? "right"
        : to.x < from.x
          ? "left"
          : to.y > from.y
            ? "down"
            : "up";
    a.route = [];
    a.travel = 0;
    a.state = a.checkedIn ? "toHall" : "rerouting";
    moved.add(a.id);
  }
  return true;
}
import { zoneAt as agentsZone } from "../../game/maps/venue";
