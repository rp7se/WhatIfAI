import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { expect,it,vi } from 'vitest';
// Navigation markup is tested in Node; actual Phaser lifecycle is checked in browser.
vi.mock('../src/components/SimulationCanvas',()=>({SimulationCanvas:()=>null}));
vi.mock('../src/components/AssetLab',()=>({AssetLab:()=>null}));
vi.mock('../src/pages/SimulationCockpitPage',()=>({SimulationCockpitPage:()=>null}));
import App from '../src/App';
import { EvidencePanel } from '../src/components/EvidencePanel';
import { CHINA_KNOWLEDGE } from '../src/services/knowledge/chinaCatalog';
import { toLegacyEvidence } from '../src/services/knowledge/compatibility';

it('renders the narrow cockpit navigation with accessible toggle, current page and every preserved route',()=>{
  const html=renderToStaticMarkup(<MemoryRouter initialEntries={['/']}><App/></MemoryRouter>);
  expect(html).toContain('application cockpit-shell');expect(html).not.toContain('menu-open');expect(html).toContain('aria-expanded="false"');expect(html).toContain('aria-controls="primary-navigation"');
  expect(html).toMatch(/aria-current="page"[^>]*class="active"[^>]*href="\/"/);
  for(const route of ['dashboard','scenarios','configuration','decisions','comparison','evidence','reports','settings'])expect(html).toContain(`href="/${route}"`);
});
it('preserves the dashboard route and correctly selects its navigation entry',()=>{
  const html=renderToStaticMarkup(<MemoryRouter initialEntries={['/dashboard']}><App/></MemoryRouter>);
  expect(html).toMatch(/aria-current="page"[^>]*class="active"[^>]*href="\/dashboard"/);expect(html).toContain('href="/simulation"');
});
it('renders a national law with its actual type, status and scope instead of a generic guide badge',()=>{
  const html=renderToStaticMarkup(<EvidencePanel evidence={[toLegacyEvidence(CHINA_KNOWLEDGE[0])]}/>);
  expect(html).toContain('国家法律');expect(html).toContain('现行有效');expect(html).toContain('中华人民共和国主席令第二十五号');expect(html).toContain('具体条款须复核');expect(html).not.toContain('官方安全指南');expect(html).not.toContain('08:00');
});
it('shows explicit unknown applicability and link status for an old user source',()=>{
  const html=renderToStaticMarkup(<EvidencePanel evidence={[{id:'old',title:'旧资料',organization:'用户资料',summary:'保留旧资料',url:'https://www.hse.gov.uk/old',sourceType:'Official guidance',mode:'built-in',publishedAt:null,retrievedAt:null}]}/>);
  expect(html).toContain('状态待核实');expect(html).toContain('链接尚未核对');expect(html).toContain('英国');expect(html).toContain('不作为已确认的直接法律依据');
});
it('labels saved live evidence as a retrieval record with its timestamp rather than fresh search',()=>{
  const item=toLegacyEvidence({...CHINA_KNOWLEDGE[0],retrievedAt:'2026-11-28T01:00:00Z'});
  const html=renderToStaticMarkup(<EvidencePanel evidence={[item]}/>);
  expect(html).toContain('已保存的检索记录');expect(html).toContain('检索记录时间');expect(html).not.toContain('实时检索成功');
});
