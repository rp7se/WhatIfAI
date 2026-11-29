import type { DecisionId } from "./simulation";
export type ActionPrerequisite = {
  id: string;
  description: string;
  satisfied: boolean;
  missingReason: string;
};
export type DecisionAction = {
  actionId: string;
  actionType: DecisionId;
  description: string;
  reasoning: string;
  prerequisites: ActionPrerequisite[];
  effects: string[];
  assumptions: string[];
  risks: string[];
  evidenceReferences: string[];
  requiresApproval: true;
  status: "awaiting-approval" | "applied" | "rejected" | "cancelled";
  requestedAt: number;
  appliedAt: number | null;
  operator: string | null;
  rejectionReason: string | null;
};
export type ActionNarrative = {
  reasoning?: string;
  assumptions?: string[];
  risks?: string[];
  evidenceReferences?: string[];
};
