import { useEffect, useRef, useState, type MutableRefObject } from 'react';
import Phaser from 'phaser';
import { VenueScene } from '../game/scenes/VenueScene';
import { WIDTH, HEIGHT } from '../game/maps/venue';
import {refreshVisibleViewport} from '../game/display/viewport';
import {FrameAudit,type FrameContext} from '../game/display/FrameAudit';
import type { Snapshot } from '../types/simulation';
import type { CausalEvent } from '../types/causality';
import type { RendererStats } from '../game/scenes/RendererStats';
import type { SimulationTimingSummary } from '../simulation/runtime/PlaybackClock';
import { loadSceneAssets, AssetLoadError, type AssetCheck } from '../game/assets/loadSceneAssets';
export type SceneControls = {
  fit: () => void;
  zoom: (factor: number) => void;
};
export type AssetStatus = {
  state: 'loading' | 'ready' | 'failed';
  checks: AssetCheck[];
  error?: string;
};
export function SimulationCanvas({
  snapshot,
  source,
  routes = true,
  view='overview',
  onEventSelect,
  layout = 'standard',
  onSelect,
  focusEvent = null,
  selected = null,
  follow = false,
  onInspect,
  onReady,
  onAssetStatus,
  onStats,
  simulationCost,
  simulationTimings,
  showPending=false,
  paused,
  controls,
  compact = false
}: {
  snapshot: Snapshot;
  source?: () => Snapshot;
  routes?: boolean;
  view?:'overview'|'flows'|'distribution';
  onEventSelect?:(event:CausalEvent)=>void;
  layout?: 'standard' | 'narrow';
  onSelect?: (id: string) => void;
  focusEvent?: CausalEvent | null;
  selected?: string | null;
  follow?: boolean;
  onInspect?: (target: {
    kind: 'zone' | 'station';
    id: string;
  }) => void;
  onReady?: () => void;
  onAssetStatus?: (status: AssetStatus) => void;
  onStats?: (stats: RendererStats) => void;
  simulationCost?: () => number;
  simulationTimings?: () => SimulationTimingSummary;
  showPending?: boolean;
  paused?: boolean;
  controls?: MutableRefObject<SceneControls | null>;
  compact?: boolean;
}) {
  const host = useRef<HTMLDivElement>(null),
    live = useRef({
      snapshot,
      source,
      routes,
      view,onEventSelect,
      onSelect,
      focusEvent,
      selected,
      follow,
      onInspect,
      onReady,
      onAssetStatus,
      onStats,
      simulationCost, simulationTimings,showPending,paused
    });
  live.current = {
    snapshot,
    source,
    routes,
    view,onEventSelect,
    onSelect,
    focusEvent,
    selected,
    follow,
    onInspect,
    onReady,
    onAssetStatus,
    onStats,
    simulationCost, simulationTimings,showPending,paused
  };
  const [retry, setRetry] = useState(0),
    [status, setStatus] = useState<AssetStatus>({
      state: 'loading',
      checks: []
    }),
    [stats, setStats] = useState<RendererStats | null>(null);
  useEffect(() => {
    const element=host.current;
    let cancelled = false,
      game: Phaser.Game | undefined,
      observer: ResizeObserver | undefined,
      visibility: IntersectionObserver | undefined,
      failed = false;
    let auditTimer:ReturnType<typeof setInterval>|undefined;
    const current=()=>live.current.source?.()??live.current.snapshot;
    let audit:FrameAudit|null=null;
    const visibilityChanged=()=>audit?.transition(performance.now(),document.visibilityState,document.hasFocus());
    const context=():FrameContext=>{const canvas=host.current?.querySelector('canvas'),r=canvas?.getBoundingClientRect();const canvases=[...document.querySelectorAll('canvas')];return {visibilityState:document.visibilityState,hasFocus:document.hasFocus(),canvasWidth:r?.width??0,canvasHeight:r?.height??0,canvasInstances:canvases.length,visibleCanvases:canvases.filter(c=>{const b=c.getBoundingClientRect();return b.width>0&&b.height>0;}).length,userAgent:navigator.userAgent,viewport:[window.innerWidth,window.innerHeight],devicePixelRatio:window.devicePixelRatio,assetFailures:failed?1:0,instanceId:host.current?.dataset.phaserInstance??null};};
    document.addEventListener('visibilitychange',visibilityChanged);window.addEventListener('focus',visibilityChanged);window.addEventListener('blur',visibilityChanged);
    const report = (next: AssetStatus) => {
      if (!cancelled) {
        setStatus(next);
        live.current.onAssetStatus?.(next);
      }
    };
    report({
      state: 'loading',
      checks: []
    });
    setStats(null);
    void loadSceneAssets(retry > 0).then(assets => {
      if (cancelled || !host.current) return;
      const scene = new VenueScene({
        source: () => live.current.source?.() ?? live.current.snapshot,
        routes: () => live.current.routes,
        onFrame:(now,cost)=>audit?.frame(now,cost),
        view:()=>live.current.view,
        onEventSelect:event=>live.current.onEventSelect?.(event),
        focus: () => live.current.focusEvent,
        selected: () => live.current.selected,
        follow: () => live.current.follow,
        onSelect: id => live.current.onSelect?.(id),
        onInspect: target => live.current.onInspect?.(target),
        simulationCost: () => live.current.simulationCost?.() ?? 0,
        simulationTimings: () => live.current.simulationTimings?.() ?? {count:0,meanMs:0,p95Ms:0},
        showPending:()=>live.current.showPending,
        paused:()=>live.current.paused,
        layout,
        manifest: assets.characters,
        environment: assets.environment,
        onAssetError: message => {
          failed = true;
          report({
            state: 'failed',
            checks: assets.checks,
            error: `Phaser 图片加载或纹理核验失败：${message}`
          });
        },
        onReady: () => {
          if (cancelled || failed) return;
          audit=new FrameAudit(performance.now(),current().time);
          visibilityChanged();
          auditTimer=setInterval(()=>{if(!cancelled)audit?.tick(performance.now(),current().time,context());},1000);
          report({
            state: 'ready',
            checks: assets.checks
          });
          if (controls) controls.current = {
            fit: () => scene.fitScene(),
            zoom: f => scene.zoomBy(f)
          };
          live.current.onReady?.();
        },
        onStats: value => {
          if (!cancelled) {
            const observed={...value,frameAudit:audit?.snapshot()};
            setStats(observed);
            live.current.onStats?.(observed);
          }
        }
      });
      game = new Phaser.Game({
        type: Phaser.AUTO,
        parent: host.current,
        width: WIDTH,
        height: HEIGHT,
        backgroundColor: '#e8edf2',
        scene,
        scale: {
          mode: Phaser.Scale.FIT,
          autoCenter: Phaser.Scale.CENTER_BOTH
        },
        render: {
          antialias: false,
          pixelArt: true,
          roundPixels: true
        },
        audio: {
          noAudio: true
        },
        fps: {
          target: 60,
          // Phaser's hard limiter discards accumulated overshoot. On the
          // measured high-refresh browser it skipped native RAF frames (163 vs
          // 43 submitted FPS). Keep native RAF; simulation TPS is independent.
          limit: 0,
          smoothStep: false
        }
      });
      host.current.dataset.phaserInstance=crypto.randomUUID();
      const refresh=()=>{if(game?.isBooted&&host.current)refreshVisibleViewport(game.scale,host.current.getBoundingClientRect());};
      observer = new ResizeObserver(refresh);
      observer.observe(host.current);
      // Keep the same Game when navigating. Hidden canvases do not consume render frames.
      if(typeof IntersectionObserver!=='undefined'){
        visibility=new IntersectionObserver(entries=>{if(!game)return;if(entries.some(e=>e.isIntersecting)){refresh();scene.restartMeasurement();setStats(null);game.loop.wake();}else game.loop.sleep();});
        visibility.observe(host.current);
      }
    }).catch(error => report({
      state: 'failed',
      checks: error instanceof AssetLoadError ? error.checks : [],
      error: error instanceof Error ? error.message : '素材加载失败'
    }));
    return () => {
      cancelled = true;
      observer?.disconnect();
      visibility?.disconnect();
      if(auditTimer)clearInterval(auditTimer);
      document.removeEventListener('visibilitychange',visibilityChanged);window.removeEventListener('focus',visibilityChanged);window.removeEventListener('blur',visibilityChanged);
      if (controls) controls.current = null;
      game?.destroy(true);
      if(element)delete element.dataset.phaserInstance;
    };
  }, [layout, retry]);
  return <div className={`simulation-viewport ${compact ? 'canvas-compact' : ''}`}>
  <div ref={host} className="canvas-host" role="img" aria-label="可交互活动现场：人物、区域、签到台" />
  {status.state === 'loading' && <div className="canvas-loading" role="status"><strong>正在准备活动现场</strong><span>检查原始素材、图片解码与动画配置…</span></div>}
  {status.state === 'failed' && <div className="canvas-loading asset-failure" role="alert"><strong>原始素材加载失败，演示尚未启动</strong><pre>{status.error}</pre><button className="button primary" onClick={() => setRetry(n => n + 1)}>重试素材加载</button><a href="/settings/assets">检查原始素材</a></div>}
  <details className="asset-diagnostics" onPointerDown={e => e.stopPropagation()} onPointerUp={e => e.stopPropagation()} onMouseDown={e => e.stopPropagation()} onMouseUp={e => e.stopPropagation()}>
   <summary>{status.state === 'ready' ? '人物原图已验证 · 环境原图已验证' : status.state === 'failed' ? '素材校验未通过' : '正在校验素材'}{stats && ` · ${stats.visibleAgents}/${stats.totalAgents} 人 · 平均 ${stats.fps.toFixed(1)} 帧/秒`}</summary>
   <p>HTTP 响应、浏览器 PNG 解码、原图尺寸及 Phaser 纹理均完成后才显示成功。原比例与透明背景保留。</p>
   {stats && <dl data-renderer-stats><dt>渲染平均帧率</dt><dd>{stats.fps.toFixed(2)} 帧/秒</dd><dt>最近一段帧率</dt><dd>{stats.recentFps.toFixed(2)} 帧/秒</dd><dt>平均帧间隔</dt><dd>{stats.meanFrameMs.toFixed(2)} 毫秒</dd><dt>帧间隔第95百分位</dt><dd>{stats.p95FrameMs.toFixed(2)} 毫秒</dd><dt>场景更新第95百分位</dt><dd>{stats.p95UpdateMs.toFixed(2)} 毫秒</dd><dt>模拟更新频率</dt><dd>{stats.simulationTps.toFixed(2)} 次/秒</dd><dt>单次模拟更新</dt><dd>{stats.simulationUpdateMs.toFixed(2)} 毫秒</dd><dt>平均模拟更新耗时</dt><dd>{stats.meanSimulationUpdateMs===null?'未知':`${stats.meanSimulationUpdateMs.toFixed(3)} 毫秒`}</dd><dt>模拟更新第95百分位</dt><dd>{stats.p95SimulationUpdateMs===null?'未知':`${stats.p95SimulationUpdateMs.toFixed(3)} 毫秒`}</dd><dt>实测模拟更新样本</dt><dd>{stats.simulationUpdateSamples}</dd><dt>可见人物 / 全部人物</dt><dd>{stats.visibleAgents} / {stats.totalAgents}</dd><dt>活跃动画</dt><dd>{stats.activeAnimations}</dd><dt>采样时长</dt><dd>{stats.sampleSeconds.toFixed(1)} 秒</dd><dt>采样中最少可见人数</dt><dd>{stats.minVisibleAgents}</dd><dt>已提交渲染帧</dt><dd>{stats.sampleFrames}</dd><dt>最低一秒分段帧率</dt><dd>{stats.minimumSecondFps.toFixed(2)}</dd></dl>}
   <div className="asset-file-list">{status.checks.map((c, i) => <div key={`${c.url}-${i}`}><b>{c.kind} · {c.state} · HTTP {c.status ?? '未知'}</b> {c.width && `${c.width}×${c.height}`}<code>{c.url}</code><span>{c.detail}</span></div>)}</div>
   <p>{status.state === 'ready' ? '原始人物与环境素材加载成功。' : '尚未通过素材验收，不使用备用图冒充成功。'}</p>
  </details>
 </div>;
}

