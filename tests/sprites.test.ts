import { expect, it } from "vitest";
import { DIRECTIONS, ROLES } from "../src/game/sprites/SpriteAdapter";
it("defines four directional animations for four distinct roles", () => {
  expect(DIRECTIONS).toEqual(["down", "left", "right", "up"]);
  expect(ROLES).toHaveLength(4);
});
