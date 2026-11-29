import type {
  DecisionAction,
  ActionPrerequisite,
  ActionNarrative,
} from "../../types/actions";
import type { DecisionId } from "../../types/simulation";
import { decisionText } from "../../i18n/domain";
import { simText } from "../../i18n/simulation";
export function buildAction(
  id: DecisionId,
  sequence: number,
  time: number,
  prerequisites: ActionPrerequisite[],
  rain: boolean,
  narrative: ActionNarrative = {},
): DecisionAction {
  const text = decisionText(rain)[id];
  return {
    actionId: `action-${time}-${sequence}`,
    actionType: id,
    description: text.recommendedAction,
    reasoning: narrative.reasoning ?? text.reasoning,
    prerequisites,
    effects: [
      id === "add-lane"
        ? simText.effectDesk
        : id === "stagger"
          ? simText.effectStagger
          : id === "reassign"
            ? simText.effectReassign
            : simText.effectReorder,
    ],
    assumptions: narrative.assumptions ?? text.assumptions,
    risks: narrative.risks ?? text.risks,
    evidenceReferences: narrative.evidenceReferences ?? [],
    requiresApproval: true,
    status: "awaiting-approval",
    requestedAt: time,
    appliedAt: null,
    operator: null,
    rejectionReason: null,
  };
}
