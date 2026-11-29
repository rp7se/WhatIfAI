import {LocalKnowledgeService} from './LocalKnowledgeService';
// Versioned composition root: retain Phase 2.4 historical manifests unchanged.
export const HANDAN_KNOWLEDGE_MANIFEST='manifest.handan-2026.json';
export const handanKnowledge=()=>new LocalKnowledgeService(undefined,HANDAN_KNOWLEDGE_MANIFEST);
