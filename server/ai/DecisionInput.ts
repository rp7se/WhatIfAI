import type {EvidenceBundle} from '../../src/types/intelligence';
/** Drop only exact duplicate rendered excerpts; original admitted hits remain untouched. */
export function decisionEvidenceInput(bundle:EvidenceBundle):EvidenceBundle{
 if(bundle.origin!=='local_knowledge')return bundle;
 return {...bundle,researchText:'原文见 localEvidence[].excerpt；不重复发送。'};
}
export function estimatedTokens(value:unknown){return Math.ceil(Buffer.byteLength(typeof value==='string'?value:JSON.stringify(value),'utf8')/3);}
