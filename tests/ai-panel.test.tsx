import { renderToStaticMarkup } from 'react-dom/server';
import { expect,it } from 'vitest';
import { EvidenceLinks,AIIntelligencePanel } from '../src/components/AIIntelligencePanel';
import { Context } from '../src/state/WorkspaceContext';
import type { Workspace } from '../src/state/WorkspaceProvider';
import { SimulationEngine } from '../src/simulation/engine/SimulationEngine';
import { DEFAULT_CONFIG } from '../src/types/simulation';
import { localDecisionAnalysis } from '../server/ai/localDemo';
import { scenarioContext } from '../src/services/decision/scenarioContext';
import { intelligenceFailureMessage } from '../src/hooks/useDecisionIntelligence';

function fixture(){const engine=new SimulationEngine(DEFAULT_CONFIG);engine.step(70);const analysis=localDecisionAnalysis(engine,scenarioContext(engine,'campus','test-version'));return {engine,analysis};}
it('keeps transport and malformed-response errors Chinese while preserving explicit server reasons',()=>{
  expect(intelligenceFailureMessage(new TypeError('Failed to fetch'))).toContain('无法连接本机');
  expect(intelligenceFailureMessage(new SyntaxError('Unexpected token'))).toContain('响应格式无效');
  expect(intelligenceFailureMessage(new Error('场景状态已变化'))).toBe('场景状态已变化');
});
it('renders clickable original evidence URLs with Chinese source labels',()=>{
  const {analysis}=fixture();const html=renderToStaticMarkup(<EvidenceLinks items={analysis.evidenceBundle.evidence.filter(e=>e.evidenceId==='hse-overview')}/>);
  expect(html).toContain('https://www.hse.gov.uk/event-safety/crowd-management.htm');expect(html).toContain('官方指南');expect(html).toContain('rel="noopener noreferrer"');
});
it('shows failed-search cached evidence read-only with its original retrieval time',()=>{
  const {engine,analysis}=fixture();const cachedEvidence={...analysis.evidenceBundle,cacheStatus:'cached',retrievedAt:'2026-11-27T10:00:00Z'};
  const workspace={sim:{started:true,snapshot:engine.snapshot()},intelligence:{analysis:null,busy:null,stale:false,error:'实时证据检索不可用',cachedEvidence,receipt:null,approval:null}} as unknown as Workspace;
  const html=renderToStaticMarkup(<Context.Provider value={workspace}><AIIntelligencePanel/></Context.Provider>);
  expect(html).toContain('缓存证据（非实时检索，仅供查看）');expect(html).toContain('原始检索时间');expect(html).toContain('未用于生成可执行的新方案');expect(html).not.toContain('校验并申请应用');expect(html).not.toContain('Claude 实时分析');
});
it('labels a reused live-analysis evidence bundle as cached rather than current search',()=>{
  const {engine,analysis}=fixture();analysis.mode='LIVE_AI';analysis.evidenceBundle.cacheStatus='cached';analysis.usage.cached=true;
  const workspace={sim:{started:true,snapshot:engine.snapshot()},intelligence:{analysis,busy:null,stale:false,error:'',receipt:null,approval:null}} as unknown as Workspace;
  const html=renderToStaticMarkup(<Context.Provider value={workspace}><AIIntelligencePanel/></Context.Provider>);
  expect(html).toContain('已复用分析缓存');expect(html).toContain('缓存证据，非本次实时检索');
});
it('never renders an application button for nonexecutable concepts',()=>{
  const {engine,analysis}=fixture();analysis.decisionOptions.forEach(o=>o.executable=false);
  const workspace={sim:{started:true,snapshot:engine.snapshot()},intelligence:{analysis,busy:null,stale:false,error:'',receipt:null,approval:null}} as unknown as Workspace;
  const html=renderToStaticMarkup(<Context.Provider value={workspace}><AIIntelligencePanel/></Context.Provider>);
  expect(html).not.toContain('校验并申请应用');expect(html).toContain('不可执行');expect(html).toContain('本地预设演示（LOCAL DEMO）');
});
it('shows an explicit stale warning and disables applying an old analysis',()=>{
  const {engine,analysis}=fixture();const workspace={sim:{started:true,snapshot:engine.snapshot()},intelligence:{analysis,busy:null,stale:true,error:'',receipt:null,approval:null}} as unknown as Workspace;
  const html=renderToStaticMarkup(<Context.Provider value={workspace}><AIIntelligencePanel/></Context.Provider>);
  expect(html).toContain('当前世界已变化');expect(html).toMatch(/disabled="">校验并申请应用/);
});
it('converts engine seconds to minutes and preserves percentages without multiplying twice',()=>{
  const {engine,analysis}=fixture(),m={...engine.metrics(),averageWait:120,scheduleDelay:180,zoneOccupancyRate:{'Check-in':12.5}};
  const receipt={beforeMetrics:m,afterMetrics:m,action:{description:'测试回执'},simulationTime:70};
  const workspace={sim:{started:true,snapshot:engine.snapshot()},intelligence:{analysis,busy:null,stale:true,error:'',receipt,approval:null}} as unknown as Workspace;
  const html=renderToStaticMarkup(<Context.Provider value={workspace}><AIIntelligencePanel/></Context.Provider>);
  expect(html).toContain('2.00 分钟');expect(html).toContain('3.00 分钟');expect(html).toContain('12.5%');expect(html).not.toContain('1250.0%');expect(html).toContain('未完成签到需求');expect(html).toContain('不能解读为等待已经改善');
});
