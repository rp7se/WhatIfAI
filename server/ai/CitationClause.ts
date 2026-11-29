import {excerptSection} from '../../src/services/knowledge/localProvenance';
/** Accept a more precise article/item only when the complete quoted range lies inside that item. */
export function matchesCitationClause(body:string,start:number,end:number,clause:string){
 const article=excerptSection(body,start,end);if(clause===article)return true;
 const named=/^(第[一二三四五六七八九十百零]+条)第([一二三四五六七八九十百零]+)项$/.exec(clause);
 if(!named||named[1]!==article)return false;
 const headings=[...body.matchAll(/^#{1,6}\s+/gm)].map(m=>m.index);
 const sectionStart=headings.filter(i=>i<=start).at(-1)??0;
 const sectionEnd=headings.find(i=>i>start)??body.length;
 if(end>sectionEnd)return false;
 const items=[...body.slice(sectionStart,sectionEnd).matchAll(/^（([一二三四五六七八九十百零]+)）/gm)].map(m=>({at:sectionStart+m.index,label:m[1]}));
 const index=items.findIndex((item,i)=>item.at<=start&&(items[i+1]?.at??sectionEnd)>=end);
 return index>=0&&items[index].label===named[2];
}
