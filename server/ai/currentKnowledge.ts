import {LocalKnowledgeService} from './LocalKnowledgeService';
// Historical audit manifests remain immutable. Application composition selects
// the current reviewed revision explicitly, including its own content hashes.
export const CURRENT_KNOWLEDGE_MANIFEST='manifest.phase2-4-final.json';
export const currentKnowledge=()=>new LocalKnowledgeService(undefined,CURRENT_KNOWLEDGE_MANIFEST);
