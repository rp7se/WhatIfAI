import type {DetailedCitation,LocalCorpus,LocalEvidenceHit} from '../../src/types/localKnowledge';
import {excerptSection} from '../../src/services/knowledge/localProvenance';
import {EvidenceValidator} from './EvidenceValidator';

// Original quotations computed from the supplied source, never generated text.
export function citationCandidates(hits:LocalEvidenceHit[],corpus:LocalCorpus):DetailedCitation[]{
  const candidates=hits.flatMap((hit,index)=>{
    const doc=corpus.documents.find(d=>d.sourceId===hit.sourceId),page=doc?.provenance?.pages.find(p=>p.start<=hit.excerptStart&&p.end>hit.excerptStart);
    const article=doc?.webProvenance?.articles.find(a=>a.start<=hit.excerptStart&&a.end>hit.excerptStart);
    if(!doc||(!page&&!article)||!hit.chunkId)return [];
    const end=Math.min(hit.excerptEnd,hit.excerptStart+120,(page??article)!.end),quote=doc.body.slice(hit.excerptStart,end),clause=excerptSection(doc.body,hit.excerptStart,end);
    if(quote.trim().length<2||!clause)return [];
    return [{citationId:`citation-${index+1}`,sourceId:hit.sourceId,documentId:hit.sourceId,chunkId:hit.chunkId,quote,pageNumber:page?.page??null,clause,sha256:doc.sha256,evidenceType:doc.sourceType}];
  });
  new EvidenceValidator().detailedReferences(candidates,hits,corpus);return candidates;
}
