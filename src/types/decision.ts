import { z } from "zod";
import { ConfigSchema } from "./simulation";
import { EvidenceSourceTypeSchema,evidenceMetadataShape } from './evidence';
export const EvidenceSchema = z.object({
  ...evidenceMetadataShape,
  jurisdiction:z.string().nullable().optional(),knowledgeType:EvidenceSourceTypeSchema.optional(),
  limitations:z.array(z.string()).optional(),
  id: z.string(),
  title: z.string(),
  organization: z.string(),
  url: z.url().refine((s) => s.startsWith("https://")),
  publishedAt: z.string().nullable(),
  retrievedAt: z.string().nullable(),
  summary: z.string(),
  sourceType: z.enum([
    "Official guidance",
    "Research · unverified",
    "Case material · unverified",
    "Industry · unverified",
  ]),
  mode: z.enum(["built-in", "live"]),
});
export type Evidence = z.infer<typeof EvidenceSchema>;
export const ContextSchema = z
  .object({
    config: ConfigSchema,
    time: z.number().min(0),
    waiting: z.number().int().min(0).max(300),
    occupancy: z.number().int().min(0).max(300),
    rain: z.boolean(),
    halted: z.boolean(),
    appliedDecisions: z
      .array(z.enum(["add-lane", "stagger", "reassign", "reorder"]))
      .max(4),
    staff: z
      .array(
        z.object({
          id: z.string().max(20),
          station: z.string().max(30),
          x: z.number(),
          y: z.number(),
        }),
      )
      .max(20),
  })
  .strict();
export type DecisionContext = z.infer<typeof ContextSchema>;
export const AIProposalSchema = z
  .object({
    id: z.enum(["add-lane", "stagger", "reassign"]),
    recommendedAction: z.string().min(1).max(160),
    reasoning: z.string().min(1).max(900),
    advantages: z.array(z.string().max(350)).min(1).max(4),
    risks: z.array(z.string().max(350)).min(1).max(4),
    assumptions: z.array(z.string().max(350)).min(1).max(5),
    evidence: z.array(z.string().max(100)).min(1).max(5),
    requiresHumanApproval: z.literal(true),
  })
  .strict();
export const AIBundleSchema = z
  .object({ decisions: z.array(AIProposalSchema).length(3) })
  .strict();
export type Proposal = z.infer<typeof AIProposalSchema> & {
  feasible: boolean;
  constraint: string;
  status: "Recommended" | "Alternative" | "Requires Verification";
};
export type Analysis = {
  decisions: Proposal[];
  evidence: Evidence[];
  aiMode: "demo" | "openai";
  searchMode: "built-in" | "live" | "fallback";
  notice: string;
  generatedAt: string;
};
