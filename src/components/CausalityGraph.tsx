import { useMemo, useState } from "react";
import {
  ReactFlow,
  ReactFlowProvider,
  Handle,
  Position,
  Background,
  useReactFlow,
  type Node,
  type Edge,
  type NodeProps,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import type { CausalEvent } from "../types/causality";
import { simText } from "../i18n/simulation";
import { zh } from "../i18n/zh";
import { clock } from "../utils/format";
import { Dialog, DataList, EmptyState } from "./ui";
type EventNode = Node<{ event: CausalEvent }, "event">;
function EventNodeView({ data }: NodeProps<EventNode>) {
  const e = data.event;
  return (
    <div className="causal-node">
      <Handle type="target" position={Position.Left} />
      <div>
        <time>{clock(e.occurredAt)}</time>
        <span>{e.affectedEntities.length} 个对象</span>
      </div>
      <strong>{simText.eventTypes[e.eventType]}</strong>
      <small>{e.triggerCondition.rule}</small>
      <footer>{e.affectedZones.map(zoneName).join("、") || "全局状态"}</footer>
      <Handle type="source" position={Position.Right} />
    </div>
  );
}
const nodeTypes = { event: EventNodeView };
export function causalLayout(events: CausalEvent[]) {
  const depths = new Map<string, number>(),
    slots = new Map<number, number>();
  const nodes = events.map((event): EventNode => {
    const depth = event.causedBy.length
      ? Math.max(...event.causedBy.map((id) => depths.get(id) ?? 0)) + 1
      : 0;
    depths.set(event.eventId, depth);
    const slot = slots.get(depth) ?? 0;
    slots.set(depth, slot + 1);
    return {
      id: event.eventId,
      type: "event",
      position: { x: depth * 310, y: slot * 180 },
      data: { event },
      ariaLabel: `${clock(event.occurredAt)} ${simText.eventTypes[event.eventType]}`,
      width: 270,
      height: 150,
    };
  });
  const edges: Edge[] = events.flatMap((e) =>
    e.causedBy.map((parent) => ({
      id: `${parent}-${e.eventId}`,
      source: parent,
      target: e.eventId,
      type: "smoothstep",
      ariaLabel: `${simText.eventTypes[events.find((p) => p.eventId === parent)!.eventType]}导致${simText.eventTypes[e.eventType]}`,
    })),
  );
  return { nodes, edges };
}
function GraphTools() {
  const flow = useReactFlow();
  return (
    <div className="graph-tools">
      <button onClick={() => void flow.zoomIn()} aria-label="放大事件图">
        放大
      </button>
      <button onClick={() => void flow.zoomOut()} aria-label="缩小事件图">
        缩小
      </button>
      <button onClick={() => void flow.fitView({ padding: 0.15 })}>
        适应全部
      </button>
    </div>
  );
}
export function CausalityGraph({
  events,
  onJump,
  onLocate,
}: {
  events: CausalEvent[];
  onJump: (event: CausalEvent) => void;
  onLocate: (event: CausalEvent) => void;
}) {
  const [selected, setSelected] = useState<CausalEvent | null>(null),
    digest = events.map((e) => e.eventId + e.eventKey).join("|");
  const model = useMemo(() => causalLayout(events), [digest]);
  if (!events.length) return <EmptyState>{simText.noCausal}</EmptyState>;
  return (
    <>
      <p className="muted small">{simText.causalHelp}</p>
      <div className="causality-graph" aria-label={simText.causalTitle}>
        <ReactFlowProvider>
          <ReactFlow<EventNode>
            forceColorMode="light"
            nodes={model.nodes}
            edges={model.edges}
            nodeTypes={nodeTypes}
            onNodeClick={(_event, node) => setSelected(node.data.event)}
            nodesDraggable={false}
            nodesConnectable={false}
            edgesFocusable={false}
            deleteKeyCode={null}
            fitView
            minZoom={0.25}
            maxZoom={1.6}
            ariaLabelConfig={{
              "node.a11yDescription.default": "按回车查看事件详情。",
              "node.a11yDescription.keyboardDisabled": "点击查看真实事件详情。",
              "edge.a11yDescription.default": "规则记录的事件因果关系。",
              "handle.ariaLabel": "事件连接点",
              "controls.ariaLabel": "事件图操作",
              "controls.zoomIn.ariaLabel": "放大事件图",
              "controls.zoomOut.ariaLabel": "缩小事件图",
              "controls.fitView.ariaLabel": "适应全部事件",
              "controls.interactive.ariaLabel": "事件图交互",
              "minimap.ariaLabel": "事件缩略图",
            }}
          >
            <Background color="#dae1eb" gap={20} />
            <GraphTools />
          </ReactFlow>
        </ReactFlowProvider>
      </div>
      <div className="event-node-index" aria-label="按时间选择事件">
        {events.map((e) => (
          <button key={e.eventId} onClick={() => setSelected(e)}>
            {clock(e.occurredAt)} {simText.eventTypes[e.eventType]}
          </button>
        ))}
      </div>
      <p className="muted small">
        图形组件：
        <a href="https://reactflow.dev" target="_blank" rel="noreferrer">
          React Flow
        </a>
        ；仅可查看真实因果关系，不能手动添加假事件或连线。
      </p>
      {selected && (
        <CausalEventDetails
          event={selected}
          events={events}
          onSelect={setSelected}
          onClose={() => setSelected(null)}
          onJump={onJump}
          onLocate={onLocate}
        />
      )}
    </>
  );
}
export function CausalEventDetails({
  event: e,
  events,
  onSelect,
  onClose,
  onJump,
  onLocate,
}: {
  event: CausalEvent;
  events: CausalEvent[];
  onSelect: (e: CausalEvent) => void;
  onClose: () => void;
  onJump: (e: CausalEvent) => void;
  onLocate: (e: CausalEvent) => void;
}) {
  const parents = events.filter((v) => e.causedBy.includes(v.eventId)),
    children = events.filter((v) => v.causedBy.includes(e.eventId));
  return (
    <Dialog title={simText.eventTypes[e.eventType]} onClose={onClose} wide>
      <DataList
        values={[
          ["发生时间", clock(e.occurredAt)],
          ["事件类型", simText.eventTypes[e.eventType]],
          ["触发原因", e.triggerCondition.rule],
          ["影响区域", e.affectedZones.map(zoneName).join("、") || "全局状态"],
          ["影响对象", `${e.affectedEntities.length} 个`],
        ]}
      />
      <h3>触发时观测值</h3>
      <DataList
        values={Object.entries(e.triggerCondition.observed).map(
          ([key, value]) => [fieldName(key), valueText(value)],
        )}
      />
      <h3>实际状态变化</h3>
      {e.stateChanges.length ? (
        <ul>
          {e.stateChanges.map((c, i) => (
            <li key={i}>
              {entityName(c.entity)} · {fieldName(c.field)}：
              {valueText(c.before)} → {valueText(c.after)}
            </li>
          ))}
        </ul>
      ) : (
        <p className="muted">初始化或规则事实，没有额外状态变更。</p>
      )}
      <div className="two-columns">
        <div>
          <h3>前置事件</h3>
          {parents.length ? (
            parents.map((p) => (
              <button
                className="text-button"
                key={p.eventId}
                onClick={() => onSelect(p)}
              >
                {clock(p.occurredAt)} {simText.eventTypes[p.eventType]}
              </button>
            ))
          ) : (
            <p className="muted">规则根事件，没有已记录前因。</p>
          )}
        </div>
        <div>
          <h3>已发生的后续事件</h3>
          {children.length ? (
            children.map((p) => (
              <button
                className="text-button"
                key={p.eventId}
                onClick={() => onSelect(p)}
              >
                {clock(p.occurredAt)} {simText.eventTypes[p.eventType]}
              </button>
            ))
          ) : (
            <p className="muted">尚无后续事件。</p>
          )}
        </div>
      </div>
      <h3>可能的后续条件</h3>
      <p>
        {e.nextPossibleEvents.map((t) => simText.eventTypes[t]).join("、") ||
          "未配置后续规则"}
      </p>
      <p className="muted small">
        可能事件尚未发生，必须继续满足各自规则；这里不会生成预测数值。
      </p>
      <details>
        <summary>查看受影响对象编号</summary>
        <p className="entity-ids">
          {e.affectedEntities.join("、") || "无具体人员对象"}
        </p>
      </details>
      <div className="modal-actions">
        <button
          className="button secondary"
          onClick={() => {
            onJump(e);
            onClose();
          }}
        >
          跳到发生时刻
        </button>
        <button
          className="button primary"
          onClick={() => {
            onLocate(e);
            onClose();
          }}
        >
          在二维场景定位
        </button>
      </div>
    </Dialog>
  );
}
export function zoneName(id: string) {
  return zh.canvas.zones[id as keyof typeof zh.canvas.zones] ?? "全局状态";
}
function fieldName(key: string) {
  return (
    (
      {
        operator: "确认操作人",
        action: "确认方案",
        context: "执行环境",
        time: "模拟时间（秒）",
        attendees: "参与人数",
        staff: "工作人员人数",
        seed: "随机种子",
        rain: "暴雨状态",
        enabled: "启用状态",
        station: "工作/签到岗位",
        redirected: "重新分配人数",
        delaySeconds: "延迟秒数",
        readyAt: "可用时刻（秒）",
        reordered: "流程调整状态",
        budgetSpent: "支出预算",
        staffId: "工作人员编号",
        serviceSeconds: "单人服务耗时（秒）",
        serviceReady: "可以提供服务",
        futureAgents: "未到场人数",
        batchSize: "每批人数",
        intervalSeconds: "批次间隔（秒）",
        queue: "排队人数",
        threshold: "模型阈值",
        occupancy: "区域参与者人数",
        people: "入口接近人数",
        widthMeters: "入口宽度（米）",
        queueThresholdReached: "排队阈值状态",
        bottleneck: "入口瓶颈状态",
        coverageReviewRequired: "岗位覆盖待复核",
        checkedIn: "已完成人数",
        complete: "完成状态",
        halted: "停止状态",
        detail: "报告情况",
        staggered: "分批状态",
      } as Record<string, string>
    )[key] ?? "状态项"
  );
}
function valueText(value: unknown): string {
  if (value === null) return "未知";
  if (typeof value === "boolean") return value ? "是" : "否";
  if (Array.isArray(value)) return value.join("、");
  const mapped = (
    {
      indoor: "室内签到岗位",
      outdoor: "室外签到岗位",
      extra: "备用签到岗位",
      hall: "主会场岗位",
      guide: "入口引导岗位",
      spare: "备用岗位",
    } as Record<string, string>
  )[String(value)];
  return mapped ?? String(value);
}

function entityName(id: string) {
  return (
    (
      {
        world: "模拟世界",
        weather: "天气",
        outdoor: "室外签到台",
        extra: "备用签到台",
        catering: "供餐安排",
        program: "活动流程",
        "check-in": "签到流程",
        "main-entry": "主要入口",
        "main-hall": "主会场",
        "arrival-plan": "到场安排",
      } as Record<string, string>
    )[id] ?? id
  );
}
