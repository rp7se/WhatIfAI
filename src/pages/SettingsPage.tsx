import { RehearsalJourney } from '../components/RehearsalJourney';
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useWorkspace } from "../state/WorkspaceProvider";
import { aiText } from "../i18n/intelligence";
import { zh } from "../i18n/zh";
import { DEFAULT_OPENAI_MODEL } from '../config/ai';
import { PageHeading, Panel, Status } from "../components/ui";
import { readSettingsResponse, settingsFailureMessage } from '../services/settingsClient';

type ProviderSettings = {
  model: string;
  provider: string;
  availability: string;
  configurationValid: boolean;
  lastLatencyMs: number | null;
  search: { gatewayCapability: string };
  aiConfigured: boolean;
  searchConfigured: boolean;
};
type ConnectionTest = {
  ok: boolean;
  model: string;
  durationMs: number;
  usage: { input_tokens: number; output_tokens: number; total_tokens: number } | null;
};

export function SettingsPage() {
  const w = useWorkspace();
  const [state, setState] = useState<ProviderSettings | null>(null);
  const [model, setModel] = useState(DEFAULT_OPENAI_MODEL);
  const [tavilyKey, setTavilyKey] = useState("");
  const [clearSearch, setClearSearch] = useState(false);
  const [busy, setBusy] = useState(false);
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<ConnectionTest | null>(null);
  const [error, setError] = useState("");

  const refresh = async () => {
    const response = await fetch("/api/settings", { cache: 'no-store' });
    const next = await readSettingsResponse<ProviderSettings>(response);
    setState(next);
    setModel(next.model);
  };

  useEffect(() => {
    void refresh().catch(error => setError(settingsFailureMessage(error)));
  }, []);

  const testConnection = async () => {
    setTesting(true);
    setError("");
    setTestResult(null);
    try {
      const response = await fetch('/api/ai/connection-test', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: '{}',
      });
      const result = await response.json() as ConnectionTest & { error?: { message?: string }; transportDiagnostic?: unknown };
      if (!response.ok) {
        const detail = result.error?.message || `连接测试失败（HTTP ${response.status}）。`;
        throw new Error(detail);
      }
      setTestResult(result);
      await refresh();
    } catch (error) {
      setError(settingsFailureMessage(error));
      await refresh().catch(() => undefined);
    } finally {
      setTesting(false);
    }
  };

  return (
    <>
      <RehearsalJourney />
      <PageHeading title={zh.page.settings[0]} description={zh.page.settings[1]} />
      <div className="settings-layout">
        <Panel title={zh.ui.aiSettings}>
          <form noValidate onSubmit={async (event) => {
            event.preventDefault();
            setBusy(true);
            setError("");
            try {
              const response = await fetch("/api/settings", {
                method: "PATCH",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ model, tavilyKey, clearSearch }),
              });
              setState(await readSettingsResponse<ProviderSettings>(response));
              setTavilyKey("");
              setClearSearch(false);
              w.notify(zh.ui.settingsSaved);
            } catch (error) {
              setError(settingsFailureMessage(error));
            } finally {
              setBusy(false);
            }
          }}>
            <div className="provider-status">
              <span>{zh.ui.aiKey}</span>
              <Status tone={state?.aiConfigured ? "success" : "neutral"}>
                {state ? state.aiConfigured ? zh.ui.configured : zh.ui.notConfigured : '状态未读取'}
              </Status>
              <span>{zh.ui.searchKey}</span>
              <Status tone={state?.searchConfigured ? "success" : "neutral"}>
                {state ? state.searchConfigured ? zh.ui.configured : zh.ui.notConfigured : '状态未读取'}
              </Status>
            </div>
            <label className="form-field">
              <span>{zh.ui.model}</span>
              <input value={model} aria-label={zh.ui.model} maxLength={100} readOnly />
            </label>
            <p className="notice">{aiText.providerSetup}</p>
            <p className="muted small">
              {!state
                ? '服务配置状态尚未读取'
                : !state.configurationValid
                  ? 'Provider、模型或 API Base URL 配置不匹配'
                  : state.availability === 'verified'
                    ? `GPT 连接已验证${state.lastLatencyMs === null ? '' : ` · 最近耗时 ${state.lastLatencyMs}ms`}`
                    : state.aiConfigured
                      ? '模型密钥已配置 · 尚未完成真实连接验证'
                      : '模型密钥未配置 · 使用本地演示'}
            </p>
            <p className="muted small">
              当前决策分析默认使用本地知识库检索，不需要额外搜索密钥；GPT 分析使用服务端 OPENAI_NEXT_API_KEY。此连接测试只发送最小请求，不读取模拟快照、不检索网页、不审批或执行方案。
            </p>
            {testResult && (
              <p role="status" className="notice">
                GPT 连接成功：{testResult.model} · {testResult.durationMs}ms
                {testResult.usage ? ` · Tokens ${testResult.usage.total_tokens}` : ' · Token 用量未知'}
              </p>
            )}
            <button type="button" className="button secondary" disabled={testing || busy || !state?.aiConfigured || !state.configurationValid} onClick={() => void testConnection()}>
              {testing ? '正在测试 GPT 连接…' : '测试 GPT 连接'}
            </button>
            <label className="form-field">
              <span>{zh.ui.searchKey}</span>
              <input type="password" autoComplete="off" placeholder={zh.ui.keyPlaceholder} value={tavilyKey} onChange={event => setTavilyKey(event.target.value)} />
            </label>
            <label className="checkbox-line">
              <input type="checkbox" checked={clearSearch} onChange={event => setClearSearch(event.target.checked)} />
              {zh.ui.clearSearch}
            </label>
            <p className="muted small">{zh.ui.keySafety}</p>
            <p className="notice">{zh.ui.settingsSession}</p>
            {error && <p role="alert" className="error-text">{error}</p>}
            <button type="submit" className="button primary" disabled={busy || testing}>
              {busy ? zh.ui.saving : zh.ui.saveSettings}
            </button>
          </form>
        </Panel>
        <div>
          <Panel title={zh.ui.interface}>
            <label className="form-field">
              <span>{zh.ui.defaultSpeed}</span>
              <select value={w.data.settings.speed} onChange={event => w.updateSettings({ ...w.data.settings, speed: Number(event.target.value) })}>
                {[1, 2, 4].map(n => <option value={n} key={n}>{n}×</option>)}
              </select>
            </label>
            <label className="checkbox-line">
              <input type="checkbox" checked={w.data.settings.routes} onChange={event => w.updateSettings({ ...w.data.settings, routes: event.target.checked })} />
              {zh.ui.showRoutes}
            </label>
            <label className="checkbox-line">
              <input type="checkbox" checked={w.data.settings.reduceMotion} onChange={event => w.updateSettings({ ...w.data.settings, reduceMotion: event.target.checked })} />
              {zh.ui.reduceMotion}
            </label>
            <p className="muted small">{zh.ui.settingsLocal}</p>
          </Panel>
          <Panel title={zh.ui.assets}>
            <p className="muted">{zh.asset.subtitle}</p>
            <Link className="button secondary" to="/settings/assets">{zh.ui.openAssets}</Link>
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
