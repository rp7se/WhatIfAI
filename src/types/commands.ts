import type { Point } from "../game/maps/venue";
import type { DecisionId } from "./simulation";
import type { ActionNarrative } from "./actions";
export type WorldCommand = { sequence: number; at: number } & (
  | { kind: "event"; event: "rain" | "catering" }
  | {
      kind: "request";
      decision: DecisionId;
      actionId: string;
      narrative: ActionNarrative;
    }
  | {
      kind: "confirm";
      actionId: string;
      operator: string;
      approved: boolean;
      context: "human" | "counterfactual";
    }
  | { kind: "cancel"; actionId: string }
  | { kind: "obstacles"; points: Point[] }
  | { kind: "emergency"; detail: string }
);
