import {
  COLS,
  ROWS,
  isObstacle,
  isEmergency,
  zoneAt,
  indoorDesk,
  outdoorDesk,
  extraDesk,
  type Point,
} from "../../game/maps/venue";
import type { WorldZone } from "../../types/world";
export const MODEL_CELL_METERS = 1;
export function traversable(
  p: Point,
  layout: "standard" | "narrow" = "standard",
  dynamic: ReadonlySet<number> = new Set(),
) {
  return (
    !isObstacle(p) &&
    !isEmergency(p) &&
    !(layout === "narrow" && p.x === 15 && (p.y < 18 || p.y > 20)) &&
    !dynamic.has(p.y * COLS + p.x)
  );
}
const names: Record<string, string> = {
  Outdoor: "室外等候区",
  "Check-in": "室内签到区",
  "Main hall": "主会场",
  Catering: "餐饮区",
  "Emergency access": "应急通道",
};
export function worldZones(layout: "standard" | "narrow"): WorldZone[] {
  const result = Object.entries(names).map(([id, label]) => ({
    id,
    label,
    cells: [] as Point[],
    areaSquareMeters: 0,
    capacity: null,
    reserved: id === "Emergency access",
  }));
  for (let y = 1; y < ROWS - 1; y++)
    for (let x = 1; x < COLS - 1; x++) {
      const p = { x, y };
      if (isObstacle(p) || (!isEmergency(p) && !traversable(p, layout)))
        continue;
      result.find((z) => z.id === zoneAt(p))!.cells.push(p);
    }
  return result.map((z) => ({
    ...z,
    areaSquareMeters: z.cells.length * MODEL_CELL_METERS ** 2,
  }));
}
export const STATION_POINTS = {
  indoor: indoorDesk,
  outdoor: outdoorDesk,
  extra: extraDesk,
};
