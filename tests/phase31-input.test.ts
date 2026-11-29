import {expect,it} from 'vitest';
import {decisionEvidenceInput,estimatedTokens} from '../server/ai/DecisionInput';
import type {EvidenceBundle} from '../src/types/intelligence';
it('removes duplicate research text without truncating admitted evidence',()=>{const b={origin:'local_knowledge',researchText:'重复原文'.repeat(100),localEvidence:[{sourceId:'test-only',excerpt:'必要官方原文',pdfPages:[1],sha256:'test'}]} as unknown as EvidenceBundle;const copy=structuredClone(b),r=decisionEvidenceInput(b);expect(r.localEvidence).toEqual(b.localEvidence);expect(b).toEqual(copy);expect(JSON.stringify(r).length).toBeLessThan(JSON.stringify(b).length);});
it('keeps native search research text',()=>{const b={origin:'native_search',researchText:'唯一原文'} as EvidenceBundle;expect(decisionEvidenceInput(b)).toBe(b);});
it('labels byte-based estimation separately from usage',()=>expect(estimatedTokens('中文')).toBe(2));
