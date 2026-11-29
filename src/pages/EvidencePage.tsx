import {RehearsalJourney} from '../components/RehearsalJourney';
import {KnowledgeIntegrityPanel} from '../components/KnowledgeIntegrityPanel';
import {HandanKnowledgeAudit} from '../components/HandanKnowledgeAudit';
import { useState } from 'react';
import { useWorkspace } from '../state/WorkspaceProvider';
import { PageHeading,Panel,Status } from '../components/ui';
import { EvidencePanel } from '../components/EvidencePanel';
import { knowledgeText as t } from '../i18n/knowledge';
import { CHINA_KNOWLEDGE } from '../services/knowledge/chinaCatalog';
import { toLegacyEvidence,toEvidenceItem } from '../services/knowledge/compatibility';
import { defaultKnowledgeScenario,filterKnowledge,SUPPORTED_REGIONS } from '../services/knowledge/policy';
import { LocalKnowledgeBrowser } from '../components/LocalKnowledgePanel';
import {currentEvidenceReview} from '../services/knowledge/currentReview';

export function EvidencePage(){
  const w=useWorkspace();
  const [search,setSearch]=useState(''),[category,setCategory]=useState('all'),[scope,setScope]=useState('applicable'),[status,setStatus]=useState('all');
  const scenario=defaultKnowledgeScenario(w.active.config.attendees,w.sim.snapshot.rain,w.active.region??null);
  const retained=[...CHINA_KNOWLEDGE,...w.analysis.evidence.map(toEvidenceItem),...w.intelligence.evidenceArchive];
  const items=filterKnowledge([...new Map(retained.map(e=>[e.evidenceId,e])).values()].map(currentEvidenceReview),scenario,{search,category,scope,status});
  return <><RehearsalJourney/>
    <PageHeading title={t.title} description={t.description} actions={<Status tone="neutral">资料索引 · 不代表实时检索</Status>}/>
    <div className="notice">{t.note}</div>
    <div className="list-toolbar knowledge-toolbar">
      <input className="search-input" aria-label={t.search} placeholder={t.search} value={search} onChange={e=>setSearch(e.target.value)}/>
      <label className="inline-field"><span>{t.region}</span><select aria-label={t.region} value={w.active.region?.code??''} onChange={e=>w.updateKnowledgeRegion(SUPPORTED_REGIONS.find(r=>r.code===e.target.value)??null)}><option value="">{t.national}</option>{SUPPORTED_REGIONS.map(r=><option key={r.code} value={r.code}>{r.name}</option>)}</select></label>
      <label className="inline-field"><span>{t.category}</span><select aria-label={t.category} value={category} onChange={e=>setCategory(e.target.value)}><option value="all">全部分类</option>{t.categories.map(c=><option key={c} value={c}>{c}</option>)}</select></label>
      <label className="inline-field"><span>{t.scope}</span><select aria-label={t.scope} value={scope} onChange={e=>setScope(e.target.value)}>{[['applicable',t.applicable],['national',t.nationalOnly],['province',t.province],['city',t.city],['international',t.international],['all',t.all]].map(([key,label])=><option key={key} value={key}>{label}</option>)}</select></label>
      <label className="inline-field"><span>{t.status}</span><select aria-label={t.status} value={status} onChange={e=>setStatus(e.target.value)}><option value="all">全部状态</option>{Object.entries(t.legalStatuses).map(([key,label])=><option key={key} value={key}>{label}</option>)}</select></label>
    </div>
    <p className="muted small">当前活动司法辖区：中国大陆{scenario.region?` · ${scenario.region.name}`:' · 未指定省市'}；显示 {items.length} 份资料。地区选择只更新证据适用范围，不重置演练。地方资料仅收录已核对的示例，未覆盖全部省市。</p>
    <Panel><KnowledgeIntegrityPanel region={w.active.region??null}/><details><summary>上一阶段的审核记录（历史快照）</summary><HandanKnowledgeAudit/></details></Panel>
    <Panel><LocalKnowledgeBrowser query={search} region={w.active.region??null}/></Panel>
    <Panel title="资料索引与历史记录（不等于已导入原文）"><EvidencePanel evidence={items.map(toLegacyEvidence)} scenario={scenario}/></Panel>
  </>;
}
