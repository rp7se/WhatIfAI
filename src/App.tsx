import {analysisModeLabel} from './i18n/analysisMode';
import { useState, useRef } from "react";
import {
  Link,
  NavLink,
  Navigate,
  Outlet,
  Route,
  Routes,
  useLocation,
} from "react-router-dom";
import {
  LayoutDashboard,
  Building2,
  SlidersHorizontal,
  Activity,
  Lightbulb,
  GitCompareArrows,
  Library,
  FileText,
  Settings,
  Menu,
  X,
  ChevronRight,
} from "lucide-react";
import { WorkspaceProvider, useWorkspace } from "./state/WorkspaceProvider";
import { zh } from "./i18n/zh";
import { aiText } from './i18n/intelligence';
import { PageHeading, EmptyState } from "./components/ui";
import { ApprovalDialog } from "./components/ApprovalDialog";
import {
  DashboardPage,
  ScenariosPage,
  ScenarioDetailPage,
  ConfigurationPage,
} from "./pages/OverviewPages";
import { EventsPage } from "./pages/SimulationPage";
import { DecisionsPage, DecisionDetailPage } from "./pages/DecisionPages";
import { ComparisonPage } from "./pages/ComparisonPage";
import { EvidencePage } from "./pages/EvidencePage";
import { ReportsPage } from "./pages/ReportsPage";
import { SettingsPage } from "./pages/SettingsPage";
import { AssetLab } from "./components/AssetLab";
import { SimulationCockpitPage } from './pages/SimulationCockpitPage';
const navigation = [
  { key: "simulation", path: "/simulation", icon: Activity },
  { key: "dashboard", path: "/dashboard", icon: LayoutDashboard },
  { key: "scenarios", path: "/scenarios", icon: Building2 },
  { key: "configuration", path: "/configuration", icon: SlidersHorizontal },
  { key: "decisions", path: "/decisions", icon: Lightbulb },
  { key: "comparison", path: "/comparison", icon: GitCompareArrows },
  { key: "evidence", path: "/evidence", icon: Library },
  { key: "reports", path: "/reports", icon: FileText },
  { key: "settings", path: "/settings", icon: Settings },
] as const;
function Shell() {
  const w = useWorkspace(),
    location = useLocation(),
    [menu, setMenu] = useState(false);
  const section = navigation.find((n) => location.pathname.startsWith(n.path));
  const cockpit=location.pathname==='/simulation'||(location.pathname==='/'&&new URLSearchParams(location.search).get('view')!=='assets');
  const cockpitSeen=useRef(cockpit);
  if(cockpit)cockpitSeen.current=true;
  return (
    <div className={`application ${cockpit?'cockpit-shell':''} ${menu ? "menu-open" : ""} experience-shell`}>
      <aside className="sidebar" id="primary-navigation" aria-label="主导航" onKeyDown={event=>{if(event.key==='Escape'){setMenu(false);(event.target as HTMLElement).blur();}}}>
        <Link className="brand" to="/" aria-label="WhatIf AI 模拟驾驶舱">
          <span className="brand-symbol">W</span>
          <span>
            <strong>{zh.brand}</strong>
            <small>{zh.product}</small>
          </span>
        </Link>
        <nav aria-label={zh.product}>
          {navigation.map((item) => (
            <NavLink
              key={item.key}
              to={item.key==='simulation'&&location.pathname==='/'?'/':item.path}
              title={zh.nav[item.key]}
              aria-label={zh.nav[item.key]}
              aria-current={cockpit&&item.key==='simulation'?'page':undefined}
              className={({isActive})=>isActive||(cockpit&&item.key==='simulation')?'active':''}
              onClick={() => setMenu(false)}
            >
              <item.icon size={18} />
              <span>{zh.nav[item.key]}</span>
            </NavLink>
          ))}
        </nav>
        <div className="sidebar-bottom">
          <span className="workspace-avatar">运</span>
          <div>
            <strong>{zh.ui.localWorkspace}</strong>
            <small>{zh.language}</small>
          </div>
        </div>
        <button className="sidebar-expand-toggle icon-button" aria-label={menu?'收起导航':'展开导航'} aria-expanded={menu} aria-controls="primary-navigation" onClick={()=>setMenu(!menu)}>
          {menu?<X size={18}/>:<Menu size={18}/>}<span>{menu?'收起导航':'展开导航'}</span>
        </button>
      </aside>
      {menu && (
        <button
          className="menu-backdrop"
          aria-label={zh.ui.close}
          onClick={() => setMenu(false)}
        />
      )}
      <div className="content-shell">
        <header className="topbar">
          <div className="breadcrumbs">
            <button
              className="icon-button menu-toggle"
              aria-label={zh.product}
              aria-expanded={menu}
              aria-controls="primary-navigation"
              onClick={() => setMenu(!menu)}
            >
              <Menu size={20} />
            </button>
            <span>{zh.ui.localWorkspace}</span>
            <ChevronRight size={13} />
            <strong>{cockpit?'WhatIf AI · 模拟驾驶舱':section ? zh.nav[section.key] : zh.ui.assets}</strong>
          </div>
          <div className="topbar-actions">
            <label className="activity-switch">
              <span>{zh.ui.currentActivity}</span>
              <select
                aria-label={zh.ui.selectActivity}
                value={w.active.id}
                onChange={(e) => w.activate(e.target.value)}
              >
                {w.data.scenarios.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </label>
            <span className="mode-label">
              <i />
              {w.intelligence.analysis ? analysisModeLabel(w.intelligence.analysis) : (w.analysis.aiMode === "openai" ? zh.ui.liveAI : zh.ui.demo)}
            </span>
          </div>
        </header>
        <main className="page-content">
          {cockpitSeen.current&&<div className="cockpit-route" hidden={!cockpit}><SimulationCockpitPage/></div>}
          <Outlet />
        </main>
        <footer className="app-footer">
          <span>{zh.disclaimer}</span>
          <span>
            {zh.brand} · {zh.language}
          </span>
        </footer>
      </div>
      {w.approval && (
        <ApprovalDialog
          action={w.approval}
          onCancel={w.cancelApproval}
          onConfirm={w.confirmDecision}
        />
      )}{" "}
      {w.toast && (
        <div className="toast" role="status">
          <span>{w.toast}</span>
          <button
            className="icon-button"
            aria-label={zh.ui.close}
            onClick={() => w.setToast("")}
          >
            <X size={15} />
          </button>
        </div>
      )}
      {w.sim.snapshot.halted && (
        <div className="emergency-banner" role="alert">
          {zh.ui.emergencyStopped}
          <button className="button secondary" onClick={w.reset}>
            {zh.ui.reset}
          </button>
        </div>
      )}
    </div>
  );
}
function Landing() {
  const location = useLocation();
  if(new URLSearchParams(location.search).get('view')!=='assets')return null;
  return (
    <Navigate
      replace
      to={
        new URLSearchParams(location.search).get("view") === "assets"
          ? "/settings/assets"
          : "/simulation"
      }
    />
  );
}
function MissingPage() {
  return (
    <>
      <PageHeading title={zh.ui.notFound} description={zh.ui.notFoundBody} />
      <EmptyState
        action={
          <Link className="button primary" to="/dashboard">
            {zh.nav.dashboard}
          </Link>
        }
      >
        {zh.ui.notFoundBody}
      </EmptyState>
    </>
  );
}
export default function App() {
  return (
    <WorkspaceProvider>
      <Routes>
        <Route element={<Shell />}>
          <Route path="/" element={<Landing />} />
          <Route path="/dashboard" element={<DashboardPage />} />
          <Route path="/scenarios" element={<ScenariosPage />} />
          <Route path="/scenarios/:id" element={<ScenarioDetailPage />} />
          <Route path="/configuration" element={<ConfigurationPage />} />
          <Route path="/simulation" element={null} />
          <Route path="/simulation/events" element={<EventsPage />} />
          <Route path="/decisions" element={<DecisionsPage />} />
          <Route path="/decisions/:id" element={<DecisionDetailPage />} />
          <Route path="/comparison" element={<ComparisonPage />} />
          <Route path="/evidence" element={<EvidencePage />} />
          <Route path="/reports" element={<ReportsPage />} />
          <Route path="/reports/:id" element={<ReportsPage />} />
          <Route path="/settings" element={<SettingsPage />} />
          <Route path="/settings/assets" element={<AssetLab />} />
          <Route path="*" element={<MissingPage />} />
        </Route>
      </Routes>
    </WorkspaceProvider>
  );
}
