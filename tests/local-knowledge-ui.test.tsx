import {renderToStaticMarkup} from 'react-dom/server';
import {expect,it} from 'vitest';
import {LocalEvidenceList,LocalKnowledgeStatus} from '../src/components/LocalKnowledgePanel';
import type {LocalEvidenceHit} from '../src/types/localKnowledge';

it('makes zero imported originals explicit without treating the twelve summaries as loaded evidence',()=>{
  const html=renderToStaticMarkup(<LocalKnowledgeStatus inventory={{status:'not_imported',indexOnlyCount:12,listedDocuments:0,readableDocuments:0,usableDocuments:0,revision:'empty',issues:[]}}/>);
  expect(html).toContain('知识库尚未完成原文导入');expect(html).toContain('可用正文 0 份');expect(html).toContain('资料索引摘要不作为官方原文');expect(html).not.toContain('已导入可检索正文');
});
it('shows a real local excerpt and metadata without inventing a missing source link or real-time search claim',()=>{
  const hit:LocalEvidenceHit={sourceId:'mock-only',evidenceId:'a:mock-only',title:'模拟资料',issuingOrganization:'模拟机构',sourceType:'official_guidance',jurisdiction:'CN',publishedAt:null,originalUrl:null,filePath:'documents/mock-only.txt',sha256:'a'.repeat(64),contentKind:'original_text',reviewStatus:'verified',reviewedBy:'Mock',reviewedAt:'2026-11-28',metadata:{},excerpt:'仅用于测试的逐字片段。',excerptStart:0,excerptEnd:13,pageOrSection:null,retrievalScore:1};
  const html=renderToStaticMarkup(<LocalEvidenceList hits={[hit]}/>);expect(html).toContain(hit.excerpt);expect(html).toContain('模拟机构');expect(html).toContain('documents/mock-only.txt');expect(html).toContain('中国大陆');expect(html).toContain('未提供可核实的原始链接');expect(html).not.toContain('href=');expect(html).toContain('非实时网页搜索');
});
