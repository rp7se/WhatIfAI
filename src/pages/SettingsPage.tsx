import {RehearsalJourney} from '../components/RehearsalJourney';
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useWorkspace } from "../state/WorkspaceProvider";
import { aiText } from "../i18n/intelligence";
import { zh } from "../i18n/zh";
import { DEFAULT_OPENAI_MODEL } from '../config/ai';
import { PageHeading, Panel, Status } from "../components/ui";
import { readSettingsResponse,settingsFailureMessage } from '../services/settingsClient';
type ProviderSettings = {
  model: string;
  availability: string;
  search: {gatewayCapability:string};
  aiConfigured: boolean;
  searchConfigured: boolean;
};
export function SettingsPage() {
  const w = useWorkspace(),
    [state, setState] = useState<ProviderSettings | null>(null),
    [model, setModel] = useState(DEFAULT_OPENAI_MODEL),
    [tavilyKey, setTavilyKey] = useState(""),
    [clearSearch, setClearSearch] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  useEffect(() => {
    fetch("/api/settings")
      .then(r=>readSettingsResponse<ProviderSettings>(r))
      .then((s: ProviderSettings) => {
        setState(s);
        setModel(s.model);
      })
      .catch(error=>setError(settingsFailureMessage(error)));
  }, []);
  return (
    <>
      <RehearsalJourney/>
      <PageHeading
        title={zh.page.settings[0]}
        description={zh.page.settings[1]}
      />
      <div className="settings-layout">
        <Panel title={zh.ui.aiSettings}>
          <form
            noValidate
            onSubmit={async (e) => {
              e.preventDefault();
              setBusy(true);
              setError("");
              try {
                const r = await fetch("/api/settings", {
                  method: "PATCH",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify({
                    model,
                    tavilyKey,
                    clearSearch,
                  }),
                });
                setState(await readSettingsResponse<ProviderSettings>(r));
                setTavilyKey("");
                setClearSearch(false);
                w.notify(zh.ui.settingsSaved);
              } catch(error) {
                setError(settingsFailureMessage(error));
              } finally {
                setBusy(false);
              }
            }}
          >
            <div className="provider-status">
              <span>{zh.ui.aiKey}</span>
              <Status tone={state?.aiConfigured ? "success" : "neutral"}>
                {state?state.aiConfigured ? zh.ui.configured : zh.ui.notConfigured:'状态未读取'}
              </Status>
              <span>{zh.ui.searchKey}</span>
              <Status tone={state?.searchConfigured ? "success" : "neutral"}>
                {!state?'状态未读取':state.searchConfigured
                  ? zh.ui.configured
                  : zh.ui.notConfigured}
              </Status>
            </div>
            <label className="form-field">
              <span>{zh.ui.model}</span>
              <input
                value={model}
                aria-label={zh.ui.model}
                maxLength={100}
                readOnly
              />
            </label>
            <p className="notice">{aiText.providerSetup}</p>
            <p className="muted small">{!state?'服务配置状态尚未读取':state.availability==='verified'?'模型连接已验证':state.aiConfigured?'模型密钥已配置 · 连接未验证':'模型密钥未配置 · 使用本地演示'}；{state?.search?.gatewayCapability==='verified'?'原生搜索已验证':'实时搜索尚未验证或不可用'}</p>
            <p className="muted small">本阶段默认使用本地知识库检索，不需要搜索 API Key；Claude 决策分析使用现有模型密钥。原生网页搜索保留为可选接口；下方 Tavily 配置属于旧版可选配置，不参与本阶段本地决策链路。</p>
            <label className="form-field">
              <span>{zh.ui.searchKey}</span>
              <input
                type="password"
                autoComplete="off"
                placeholder={zh.ui.keyPlaceholder}
                value={tavilyKey}
                onChange={(e) => setTavilyKey(e.target.value)}
              />
            </label>
            <label className="checkbox-line">
              <input
                type="checkbox"
                checked={clearSearch}
                onChange={(e) => setClearSearch(e.target.checked)}
              />
              {zh.ui.clearSearch}
            </label>
            <p className="muted small">{zh.ui.keySafety}</p>
            <p className="notice">{zh.ui.settingsSession}</p>
            {error && (
              <p role="alert" className="error-text">
                {error}
              </p>
            )}
            <button type="submit" className="button primary" disabled={busy}>
              {busy ? zh.ui.saving : zh.ui.saveSettings}
            </button>
          </form>
        </Panel>
        <div>
          <Panel title={zh.ui.interface}>
            <label className="form-field">
              <span>{zh.ui.defaultSpeed}</span>
              <select
                value={w.data.settings.speed}
                onChange={(e) =>
                  w.updateSettings({
                    ...w.data.settings,
                    speed: Number(e.target.value),
                  })
                }
              >
                {[1, 2, 4].map((n) => (
                  <option value={n} key={n}>
                    {n}×
                  </option>
                ))}
              </select>
            </label>
            <label className="checkbox-line">
              <input
                type="checkbox"
                checked={w.data.settings.routes}
                onChange={(e) =>
                  w.updateSettings({
                    ...w.data.settings,
                    routes: e.target.checked,
                  })
                }
              />
              {zh.ui.showRoutes}
            </label>
            <label className="checkbox-line">
              <input
                type="checkbox"
                checked={w.data.settings.reduceMotion}
                onChange={(e) =>
                  w.updateSettings({
                    ...w.data.settings,
                    reduceMotion: e.target.checked,
                  })
                }
              />
              {zh.ui.reduceMotion}
            </label>
            <p className="muted small">{zh.ui.settingsLocal}</p>
          </Panel>
          <Panel title={zh.ui.assets}>
            <p className="muted">{zh.asset.subtitle}</p>
            <Link className="button secondary" to="/settings/assets">
              {zh.ui.openAssets}
            </Link>
          </Panel>
          <Panel title={zh.ui.systemInfo}>
            <p>{zh.ui.localOnly}</p>
            <p className="muted small">{zh.ui.noProvider}</p>
          </Panel>
        </div>
      </div>
    </>
  );
}
