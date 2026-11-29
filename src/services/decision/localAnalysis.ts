import { CHINA_KNOWLEDGE } from '../knowledge/chinaCatalog';
import { toLegacyEvidence,toEvidenceItem } from '../knowledge/compatibility';
import type {
  Analysis,
  DecisionContext,
  Evidence,
  Proposal,
} from "../../types/decision";
import {
  analysisMessages,
  decisionText,
  evidenceText,
} from "../../i18n/domain";
const urls: Record<string, string> = {
  "hse-overview": "crowd-management.htm",
  "hse-assess": "crowd-management-assess.htm",
  "hse-controls": "crowd-management-controls.htm",
  "hse-monitor": "crowd-management-monitoring.htm",
  "hse-emergency": "incidents-and-emergencies.htm",
};
const originalTitles: Record<string, string> = {
  "hse-overview": "Managing crowds safely",
  "hse-assess": "Assess crowd safety risks and identify hazards",
  "hse-controls": "Put crowd controls in place",
  "hse-monitor": "Monitor the crowd",
  "hse-emergency": "Planning for incidents and emergencies",
};
export const BUILTIN_EVIDENCE: Evidence[] = Object.keys(urls).map((id) => ({
  id,
  title: originalTitles[id],
  organization: "UK Health and Safety Executive",
  url: `https://www.hse.gov.uk/event-safety/${urls[id]}`,
  summary: evidenceText[id].summary,
  sourceType: "Official guidance",
  mode: "built-in",
  publishedAt: null,
  retrievedAt: null,
}));
BUILTIN_EVIDENCE.push(
  {
    id: "helbing-2000",
    title: "Simulating Dynamical Features of Escape Panic",
    organization: "赫尔宾、法尔卡什、维切克（作者公开存档）",
    url: "https://arxiv.org/abs/cond-mat/0009448",
    summary: evidenceText["helbing-2000"].summary,
    sourceType: "Research · unverified",
    mode: "built-in",
    publishedAt: "2000-09-28",
    retrievedAt: null,
  },
  {
    id: "hillsborough-iopc",
    title: "The Operation Resolve investigation",
    organization: "英国独立警察行为办公室",
    url: "https://www.policeconduct.gov.uk/hillsborough-report/executive-summary/operation-resolve-investigation",
    summary: evidenceText["hillsborough-iopc"].summary,
    sourceType: "Case material · unverified",
    mode: "built-in",
    publishedAt: null,
    retrievedAt: null,
  },
);
// Enrich old entries in memory; IDs, URLs and historical reports remain intact.
BUILTIN_EVIDENCE.forEach(e=>Object.assign(e,toLegacyEvidence(toEvidenceItem(e))));
BUILTIN_EVIDENCE.unshift(...CHINA_KNOWLEDGE.map(toLegacyEvidence));
export function localAnalysis(
  c: DecisionContext,
  evidence: Evidence[] = BUILTIN_EVIDENCE,
): Analysis {
  const available = c.staff.some((s) =>
      ["outdoor", "spare"].includes(s.station),
    ),
    hall = c.staff.some((s) => s.station === "hall"),
    copy = decisionText(c.rain);
  const fields = (id: keyof typeof copy) => {
    const { effect, ...value } = copy[id];
    return value;
  };
  const proposals: Proposal[] = [
    {
      id: "add-lane",
      ...fields("add-lane"),
      evidence: ["cn-emergency-law-2024", "cn-public-gathering-notice", "cn-rain-warning-guide"],
      requiresHumanApproval: true,
      feasible:
        c.rain &&
        c.config.reserveSpaceAvailable &&
        c.config.reserveEquipmentAvailable &&
        c.config.desks >= 2 &&
        c.config.budget >= 350 &&
        available,
      status: "Requires Verification",
    },
    {
      id: "stagger",
      ...fields("stagger"),
      evidence: ["cn-public-gathering-notice", "cn-emergency-law-2024"],
      requiresHumanApproval: true,
      feasible: c.time < c.config.arrivalWindow,
      status: "Alternative",
    },
    {
      id: "reassign",
      ...fields("reassign"),
      evidence: ["cn-emergency-law-2024", "cn-public-gathering-notice", "cn-university-fire-rule"],
      requiresHumanApproval: true,
      feasible: hall,
      status: "Alternative",
    },
  ];
  proposals.forEach((p) => {
    p.evidence = p.evidence.filter((id) => evidence.some((e) => e.id === id));
    if (!p.evidence.length) p.evidence = evidence.slice(0, 1).map((e) => e.id);
    if (c.halted || c.appliedDecisions.includes(p.id)) p.feasible = false;
  });
  proposals.sort((a, b) => Number(b.feasible) - Number(a.feasible));
  proposals.forEach(
    (p, i) =>
      (p.status = !p.feasible
        ? "Requires Verification"
        : i === 0
          ? "Recommended"
          : "Alternative"),
  );
  return {
    decisions: proposals,
    evidence,
    aiMode: "demo",
    searchMode: "built-in",
    generatedAt: new Date().toISOString(),
    notice: analysisMessages.demo,
  };
}
