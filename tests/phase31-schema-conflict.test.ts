import {it,expect} from 'vitest';
import fs from 'node:fs';import {z} from 'zod';
import {DecisionDraftV2Schema,DecisionReasoningSchema} from '../src/types/intelligence';
import {parseDecisionJSON,outputContract} from '../server/ai/DecisionJSON';
import {providerSchema} from '../server/ai/providerSchema';
const raw=JSON.parse(fs.readFileSync('tests/fixtures/phase31-final-conflict-response.json','utf8')).text;
const historical=()=>parseDecisionJSON(raw) as any;
// Constructed valid test sample only; never used to replace the historical response.
const valid=()=>{const v=historical();delete v.decisionReasoning.comparison[1].difzaculty;return v;};
it('parses historical text without removing conflicting fields',()=>{const v=historical(),c=v.decisionReasoning.comparison[1];expect(c.difficulty).toBe(c.difzaculty);const r=DecisionDraftV2Schema.safeParse(v);expect(r.success).toBe(false);if(!r.success)expect(r.error.issues).toMatchObject([{code:'unrecognized_keys',path:['decisionReasoning','comparison',1],keys:['difzaculty']}]);});
it('does not normalize a lone similar misspelling by guessing',()=>{const v=historical();delete v.decisionReasoning.comparison[1].difficulty;expect(DecisionDraftV2Schema.safeParse(v).success).toBe(false);});
it('constructed valid schema fixture passes, not historical repair',()=>expect(DecisionDraftV2Schema.safeParse(valid()).success).toBe(true));
it.each(['otherUnknown','Difficulty','difzaculty'])('rejects extra %s',key=>{const v=valid();v.decisionReasoning.comparison[0][key]='测试';expect(DecisionDraftV2Schema.safeParse(v).success).toBe(false);});
it('rejects missing required field',()=>{const v=valid();delete v.situationSummary;expect(DecisionDraftV2Schema.safeParse(v).success).toBe(false);});
it('rejects illegal enum',()=>{const v=valid();v.status='invented';expect(DecisionDraftV2Schema.safeParse(v).success).toBe(false);});
it('Zod and provider schema agree on strict comparison fields',()=>{const json=z.toJSONSchema(DecisionReasoningSchema);const p=providerSchema(json) as any;expect(p.properties.comparison.items.additionalProperties).toBe(false);expect(p.properties.comparison.items.required).toContain('difficulty');expect(p.properties.comparison.items.properties).not.toHaveProperty('difzaculty');expect(outputContract(json)).toContain(JSON.stringify(json));});
