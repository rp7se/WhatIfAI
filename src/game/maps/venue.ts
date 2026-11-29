export type Point = { x: number; y: number };
export const COLS = 48,
  ROWS = 32,
  CELL = 20;
export const WIDTH = COLS * CELL,
  HEIGHT = ROWS * CELL;
export const indoorDesk = { x: 22, y: 14 };
export const outdoorDesk = { x: 8, y: 13 };
export const extraDesk = { x: 27, y: 14 };
export const zoneAt = (p: Point): string =>
  p.x < 15
    ? "Outdoor"
    : p.y >= 27
      ? "Emergency access"
      : p.x < 30
        ? p.x >= 18 && p.x <= 28 && p.y <= 6
          ? "Catering"
          : "Check-in"
        : "Main hall";
export function isEmergency(p: Point) {
  return p.x >= 15 && p.y >= 27;
}
export function isObstacle(p: Point) {
  const { x, y } = p;
  if (x < 1 || x >= COLS - 1 || y < 1 || y >= ROWS - 1) return true;
  if (x === 15 && !(y >= 16 && y <= 21) && !(y >= 28 && y <= 29)) return true;
  if (y === 5 && x >= 34 && x <= 44) return true;
  if (x >= 33 && x <= 45 && y >= 9 && y <= 19 && y % 3 === 0 && x % 4 === 1)
    return true;
  if (y === 4 && x >= 18 && x <= 27) return true;
  if (
    (y === 13 && x >= 21 && x <= 23) ||
    (y === 13 && x >= 26 && x <= 28) ||
    (y === 12 && x >= 7 && x <= 9)
  )
    return true;
  return false;
}
export function walkable(p: Point) {
  return !isObstacle(p) && !isEmergency(p);
}
export const center = (p: Point) => ({
  x: (p.x + 0.5) * CELL,
  y: (p.y + 0.5) * CELL,
});
