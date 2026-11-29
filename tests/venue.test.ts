import { describe, it, expect } from "vitest";
import { isObstacle, isEmergency, walkable } from "../src/game/maps/venue";
describe("venue", () => {
  it("separates walls, entrance and emergency corridor", () => {
    expect(isObstacle({ x: 15, y: 8 })).toBe(true);
    expect(walkable({ x: 15, y: 18 })).toBe(true);
    expect(isEmergency({ x: 30, y: 28 })).toBe(true);
    expect(walkable({ x: 30, y: 28 })).toBe(false);
  });
});
