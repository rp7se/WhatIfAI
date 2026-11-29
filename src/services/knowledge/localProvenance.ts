import type {LocalDocument} from '../../types/localKnowledge';

// Offsets refer to UTF-16 string positions, the same units used by slice().
export function excerptPages(doc:LocalDocument,start:number,end:number){
  return doc.provenance?.pages.filter(p=>p.start<end&&p.end>start).map(p=>p.page);
}
export function excerptSection(body:string,start:number,end:number){
  const headings=[...body.matchAll(/^#{1,6}\s+(.+)$/gm)].map(m=>({at:m.index,label:m[1].slice(0,180)}));
  const label=headings.find(h=>h.at>=start&&h.at<end)?.label??headings.filter(h=>h.at<=start).at(-1)?.label??null;
  return label?.match(/^第[一二三四五六七八九十百零]+条/)?.[0]??label;
}
