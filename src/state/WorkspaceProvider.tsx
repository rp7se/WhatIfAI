import type { CausalEvent } from "../types/causality";
import type { DecisionAction } from "../types/actions";
import {reportReview} from '../services/presentation/reportReview';
import {
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { useSimulation } from "../hooks/useSimulation";
import { useDecisionIntelligence } from '../hooks/useDecisionIntelligence';
import { intelligenceReportEvidence } from '../services/reports';
import { Context } from "./WorkspaceContext";
import { decisionContext } from "../services/decision/context";
import { localAnalysis } from "../services/decision/localAnalysis";
import {
  chineseAnalysis,
  analysisMessages,
  constraintText,
} from "../i18n/domain";
import { zh } from "../i18n/zh";
import type { Analysis, Proposal } from "../types/decision";
import type { DecisionId, ScenarioConfig } from "../types/simulation";
import type {
  ComparisonRequest,
  ComparisonResult,
} from "../simulation/engine/comparison";
import {
  readWorkspace,
  initialWorkspaceForPageLoad,
  createInitialRehearsal,
  STORAGE_KEY,
  type WorkspaceData,
  type Scenario,
  type SavedReport,
  type PlanId,
} from "./storage";
export type PairResult = {
  id: Exclude<PlanId, "baseline">;
  result: ComparisonResult;
};
function useWorkspaceState() {
  const initial = useRef<WorkspaceData | null>(null);
  if (!initial.current)
    initial.current = initialWorkspaceForPageLoad(readWorkspace(
      typeof localStorage === "undefined" ? undefined : localStorage,
    ));
  const [data, setData] = useState(initial.current);
  const sim = useSimulation(() => createInitialRehearsal(initial.current!));
  const [toast, setToast] = useState(""),
    [analysis, setAnalysis] = useState<Analysis>(() =>
      localAnalysis(decisionContext(sim.engineRef.current!)),
    ),
    [busy, setBusy] = useState(false),
    [analysisAt, setAnalysisAt] = useState(0),
    [approval, setApproval] = useState<DecisionAction | null>(
      () =>
        [...sim.snapshot.decisionActions]
          .reverse()
          .find((a) => a.status === "awaiting-approval") ?? null,
    );
  const [focusedEvent, setFocusedEvent] = useState<CausalEvent | null>(null);
  const [pairs, setPairs] = useState<PairResult[]>([]),
    [progress, setProgress] = useState<number | null>(null),
    [compareError, setCompareError] = useState("");
  const worker = useRef<Worker | null>(null),
    request = useRef(0),
    controller = useRef<AbortController | null>(null);
  const compareGeneration = useRef(0),
    rejectComparison = useRef<(() => void) | null>(null);
  const manualEvents = useRef(initial.current.run?.manualEvents ?? []);
  const active =
    data.scenarios.find((s) => s.id === data.activeId) ?? data.scenarios[0];
  const intelligence=useDecisionIntelligence(sim,active.id,active.region??null);
  const notify = useCallback((message: string) => setToast(message), []);
  const refreshAnalysis = useCallback(async () => {
    const id = ++request.current;
    controller.current?.abort();
    const abort = new AbortController();
    controller.current = abort;
    const context = decisionContext(sim.engineRef.current!);
    setAnalysis(localAnalysis(context));
    setAnalysisAt(context.time);
    setBusy(true);
    const timeout = setTimeout(() => abort.abort(), 55000);
    try {
      const response = await fetch("/api/analyze", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(context),
        signal: abort.signal,
      });
      if (!response.ok) throw new Error();
      const result = (await response.json()) as Analysis;
      if (id === request.current) setAnalysis(chineseAnalysis(result, context));
    } catch {
      if (id === request.current)
        setAnalysis({
          ...localAnalysis(context),
          notice: analysisMessages.backendFailed,
        });
    } finally {
      clearTimeout(timeout);
      if (id === request.current) setBusy(false);
    }
  }, [sim.engineRef]);
  const congestion = sim.snapshot.events.some((e) => e.type === "congestion");
  useEffect(() => {
    if (!sim.snapshot.halted) {
      const context = decisionContext(sim.engineRef.current!);
      setAnalysis(localAnalysis(context));
      setAnalysisAt(context.time);
    }
    else {
      controller.current?.abort();
      request.current++;
      setBusy(false);
    }
  }, [
    sim.revision,
    sim.snapshot.rain,
    congestion,
    sim.snapshot.decisions.length,
    sim.snapshot.halted,
    refreshAnalysis,
  ]);
  useEffect(() => {
    sim.setSpeed(initial.current!.settings.speed);
  }, []);
  useEffect(() => {
    document.documentElement.lang = "zh-CN";
    document.documentElement.dataset.reduceMotion = String(
      data.settings.reduceMotion,
    );
  }, [data.settings.reduceMotion]);
  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(""), 4500);
    return () => clearTimeout(timer);
  }, [toast]);
  useEffect(() => {
    const save = () => {
      const e = sim.engineRef.current!;
      try {
        localStorage.setItem(
          STORAGE_KEY,
          JSON.stringify({
            ...data,
            run: {
              scenarioId: data.activeId,
              checkpoint: e.exportCheckpoint(),
              manualEvents: manualEvents.current,
              time: e.time,
              schedule: e.schedule,
              decisions: e.decisionPlan(),
              halted: e.halted,
            },
          }),
        );
      } catch {
        /* In-memory operation remains functional. */
      }
    };
    save();
    const timer = setInterval(save, 5000);
    window.addEventListener("beforeunload", save);
    return () => {
      clearInterval(timer);
      window.removeEventListener("beforeunload", save);
      save();
    };
  }, [data, sim.playing, sim.revision, sim.engineRef]);
  useEffect(
    () => () => {
      controller.current?.abort();
      worker.current?.terminate();
      compareGeneration.current++;
      rejectComparison.current?.();
    },
    [],
  );
  const clearComparison = () => {
    compareGeneration.current++;
    rejectComparison.current?.();
    rejectComparison.current = null;
    worker.current?.terminate();
    worker.current = null;
    setProgress(null);
    setPairs([]);
    setCompareError("");
  };
  const activate = (id: string) => {
    const next = data.scenarios.find((s) => s.id === id);
    if (!next) return;
    clearComparison();
    setFocusedEvent(null);
    manualEvents.current = [];
    sim.reset(next.config);
    setData((d) => ({ ...d, activeId: id, run: undefined }));
    notify(zh.ui.switched);
  };
  const updateScenario = (
    config: ScenarioConfig,
    metadata?: Partial<Pick<Scenario, "name" | "description" | "startAt">>,
  ) => {
    clearComparison();
    setFocusedEvent(null);
    manualEvents.current = [];
    sim.reset(config);
    setData((d) => ({
      ...d,
      scenarios: d.scenarios.map((s) =>
        s.id === d.activeId
          ? { ...s, ...metadata, config, updatedAt: new Date().toISOString() }
          : s,
      ),
      run: undefined,
    }));
    notify(zh.ui.saveSuccess);
  };
  const createScenario = (name: string, description: string) => {
    const next: Scenario = {
      ...active,
      id: crypto.randomUUID(),
      name,
      description,
      config: { ...active.config },
      updatedAt: new Date().toISOString(),
    };
    clearComparison();
    setFocusedEvent(null);
    manualEvents.current = [];
    sim.reset(next.config);
    setData((d) => ({
      ...d,
      scenarios: [...d.scenarios, next],
      activeId: next.id,
      run: undefined,
    }));
    notify(zh.ui.createSuccess);
    return next.id;
  };
  const togglePlan = (id: PlanId) => {
    clearComparison();
    setData((d) => ({
      ...d,
      plans: d.plans.includes(id)
        ? d.plans.filter((p) => p !== id)
        : [...d.plans, id],
    }));
  };
  const addPlan = (id: PlanId) => {
    if (!data.plans.includes(id)) clearComparison();
    setData((d) => ({
      ...d,
      plans: d.plans.includes(id) ? d.plans : [...d.plans, id],
    }));
    notify(zh.ui.compareAdded);
  };
  const confirmDecision = (operator: string) => {
    if (!approval) return;
    const result = sim.engineRef.current!.confirmAction(
      approval.actionId,
      operator,
      true,
    );
    sim.publish();
    notify(
      result.ok
        ? zh.ui.decisionApplied
        : constraintText(result.reason, approval.actionType),
    );
    setApproval(null);
  };
  const requestApproval = (proposal: Proposal) => {
    if(!sim.started){notify('请先开始应急演练。');return;}
    sim.setPlaying(false);
    setApproval(
      sim.engineRef.current!.requestAction(proposal.id, {
        reasoning: proposal.reasoning,
        risks: proposal.risks,
        assumptions: proposal.assumptions,
        evidenceReferences: proposal.evidence,
      }),
    );
    sim.publish();
  };
  const applyInitial = () => {
    if(!sim.started){notify('请先开始应急演练。');return;}
    sim.setPlaying(false);
    setApproval(sim.engineRef.current!.requestAction("reorder"));
    sim.publish();
  };
  const reset = () => {
    controller.current?.abort();request.current++;setBusy(false);setApproval(null);
    setFocusedEvent(null);
    manualEvents.current = [];
    clearComparison();
    sim.reset();
  };
  const saveReport = () => {
    const e = sim.engineRef.current!,
      s = e.snapshot();
    const report: SavedReport = {
      decisionReview:reportReview(intelligence.analysis,intelligence.receipt),
      modelVersion: "simulation-2.0",
      id: crypto.randomUUID(),
      scenarioId: active.id,
      scenarioName: active.name,
      createdAt: new Date().toISOString(),
      time: s.time,
      config: { ...e.config },
      metrics: structuredClone(s.metrics),
      events: structuredClone(s.events),
      decisions: structuredClone(s.decisions),
      complete: s.complete,
      halted: s.halted,
      evidence: structuredClone([...new Map([...analysis.evidence,...intelligenceReportEvidence(intelligence.evidenceArchive)].map(item=>[item.id,item])).values()]),
    };
    setData((d) => ({ ...d, reports: [report, ...d.reports].slice(0, 20) }));
    notify(zh.ui.reportSaved);
    return report.id;
  };
  const runComparison = async () => {
    if (data.plans.length < 2) {
      setCompareError(zh.ui.compareNeedTwo);
      return;
    }
    sim.setPlaying(false);
    clearComparison();
    const generation = compareGeneration.current;
    setProgress(0);
    const ids = data.plans.filter(
      (id): id is Exclude<PlanId, "baseline"> => id !== "baseline",
    );
    const engine = sim.engineRef.current!;
    const base = {
      initialState: engine.initialCheckpoint(),
      commands: engine.commands(),
      config: structuredClone(engine.config),
      schedule: structuredClone(engine.schedule),
      decisions: structuredClone(engine.decisionPlan()),
      at: Math.max(60, engine.time),
    };
    const completed: PairResult[] = [];
    try {
      for (let index = 0; index < ids.length; index++) {
        const id = ids[index];
        const result = await new Promise<ComparisonResult>(
          (resolve, reject) => {
            rejectComparison.current = () => reject(new Error("cancelled"));
            const next = new Worker(
              new URL(
                "../simulation/engine/comparison.worker.ts",
                import.meta.url,
              ),
              { type: "module" },
            );
            worker.current = next;
            next.onmessage = (event) => {
              if (event.data.type === "progress")
                setProgress((index + event.data.progress) / ids.length);
              if (event.data.type === "result") {
                next.terminate();
                worker.current = null;
                resolve(event.data.result);
              }
              if (event.data.type === "error") {
                next.terminate();
                worker.current = null;
                reject(new Error(zh.ui.compareError));
              }
            };
            next.onerror = () => {
              next.terminate();
              worker.current = null;
              reject(new Error(zh.ui.compareError));
            };
            next.postMessage({
              ...base,
              action: id,
            } satisfies ComparisonRequest);
          },
        );
        if (generation !== compareGeneration.current) return;
        rejectComparison.current = null;
        completed.push({ id, result });
        setPairs([...completed]);
      }
      setProgress(null);
    } catch {
      if (generation !== compareGeneration.current) return;
      rejectComparison.current = null;
      setProgress(null);
      setCompareError(zh.ui.compareError);
    }
  };
  const triggerEvent = (type: "rain" | "catering") => {
    if(!sim.started){notify('请先开始应急演练。');return;}
    const engine = sim.engineRef.current!;
    if (engine.halted || engine.complete) return;
    manualEvents.current = [
      ...manualEvents.current.filter((event) => event.type !== type),
      { type, time: engine.time },
    ];
    engine.trigger(type);
    sim.publish();
  };
  const updateSettings = (settings: WorkspaceData["settings"]) => {
    setData((d) => ({ ...d, settings }));
    sim.setSpeed(settings.speed);
  };
  return {
    sim,
    intelligence,
    focusedEvent,
    locateEvent: (event: CausalEvent) => {
      sim.seek(event.occurredAt);
      setFocusedEvent(event);
    },
    clearEventFocus: () => setFocusedEvent(null),
    data,
    active,
    updateKnowledgeRegion:(region:Scenario['region'])=>setData(d=>({...d,scenarios:d.scenarios.map(s=>s.id===d.activeId?{...s,region,updatedAt:new Date().toISOString()}:s)})),
    analysis: {
      ...analysis,
      decisions: analysis.decisions.map((p) => {
        const check = sim.engineRef.current!.canApply(p.id);
        return {
          ...p,
          feasible: check.ok,
          constraint: check.reason,
          status: check.ok ? p.status : ("Requires Verification" as const),
        };
      }),
    },
    busy,
    analysisAt,
    refreshAnalysis,
    toast,
    setToast,
    notify,
    approval,
    setApproval,
    requestApproval,
    confirmDecision,
    cancelApproval: () => {
      if (approval) sim.engineRef.current!.cancelAction(approval.actionId);
      sim.publish();
      setApproval(null);
    },
    activate,
    updateScenario,
    createScenario,
    addPlan,
    togglePlan,
    pairs,
    progress,
    compareError,
    runComparison,
    cancelComparison: clearComparison,
    reset,
    saveReport,
    updateSettings,
    applyInitial,
    triggerEvent,
  };
}
export type Workspace = ReturnType<typeof useWorkspaceState>;
export function WorkspaceProvider({ children }: { children: ReactNode }) {
  const value = useWorkspaceState();
  return <Context.Provider value={value}>{children}</Context.Provider>;
}
export function useWorkspace() {
  const value = useContext(Context);
  if (!value) throw new Error("工作区上下文未初始化");
  return value;
}
