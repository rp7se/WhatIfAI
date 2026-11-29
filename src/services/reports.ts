import { toLegacyEvidence } from './knowledge/compatibility';
import type { Metrics } from "../types/simulation";
import type { SavedReport } from "../state/storage";
import type { Evidence } from "../types/decision";
import type { EvidenceItem } from '../types/intelligence';
import { aiText } from '../i18n/intelligence';
import { zh, dateTime, minutesZh } from "../i18n/zh";
import { decisionText, eventView, evidenceView } from "../i18n/domain";
import { clock } from "../utils/format";
export function metricRows(m: Metrics) {
  return [
    {
      key: "averageWait",
      label: zh.ui.averageWait,
      value: m.averageWait,
      format: minutesZh,
    },
    {
      key: "maxQueue",
      label: zh.ui.maxQueue,
      value: m.maxQueue,
      format: (n: number) => `${n} ${zh.ui.person}`,
    },
    {
      key: "peakOccupancy",
      label: zh.ui.peakOccupancy,
      value: m.peakOccupancy,
      format: (n: number) => `${n} ${zh.ui.person}`,
    },
    {
      key: "completionTime",
      label: zh.ui.completion,
      value: m.completionTime,
      format: minutesZh,
    },
    {
      key: "staffWorkload",
      label: zh.ui.staffWorkload,
      value: m.staffWorkload,
      format: (n: number) => `${n.toFixed(1)}%`,
    },
    {
      key: "scheduleDelay",
      label: zh.ui.delay,
      value: m.scheduleDelay,
      format: minutesZh,
    },
  ].map((row) => ({
    ...row,
    unavailable:
      row.key === "completionTime" ? zh.ui.notCompleted : zh.ui.unknown,
  }));
}
export function reportMarkdown(report: SavedReport, evidence: Evidence[] = []) {
  return [
    `# ${zh.brand} · ${zh.ui.reportTitle}`,
    `模型版本：${report.modelVersion === "simulation-2.0" ? "智能推演 2.0" : "旧版快照，保留历史指标口径"}`,
    `${zh.ui.currentActivity}：${report.scenarioName}`,
    `${zh.ui.generated}：${dateTime(report.createdAt)}`,
    `${zh.ui.measuredAt}：${clock(report.time)} · ${zh.ui.seed}：${report.config.seed}`,
    `## ${zh.ui.reportSummary}`,
    `${zh.ui.checkedIn}：${report.metrics.checkedIn}/${report.metrics.total}`,
    [
      `| ${zh.ui.metricDetail} | ${zh.ui.comparisonResults} |`,
      "| --- | --- |",
      ...metricRows(report.metrics).map(
        (r) =>
          `| ${r.label} | ${r.value === null ? r.unavailable : r.format(r.value)} |`,
      ),
    ].join("\n"),
    `## ${zh.ui.decisionHistory}`,
    ...(report.decisions.length
      ? report.decisions.map(
          (d) =>
            `- ${clock(d.time)} ${decisionText()[d.id].recommendedAction} · 操作人：${d.operator ?? "旧版未记录"}`,
        )
      : [zh.ui.noDecisions]),
    `## ${zh.ui.timeline}`,
    ...report.events.map(
      (e) => `- ${clock(e.time)} ${eventView(e).title}：${eventView(e).detail}`,
    ),
    `## ${zh.ui.evidenceBasis}`,
    '以下为历史与辅助资料索引，不等于本次准入证据。只有“决策复盘”中保存的已核验原文引用用于本次方案；索引、旧版资料和模型知识不能补作有效依据。',
    ...evidence.map(
      (e) =>
        `- [${evidenceView(e).title}](${e.url})：${evidenceView(e).summary}`,
    ),
    `## ${zh.ui.unresolved}`,
    ...(report.decisionReview?[
      '## 决策复盘（保存时的记录）',
      `分析模式：${report.decisionReview.mode}`,
      `用户描述（待核实）：${report.decisionReview.eventDescription}`,
      report.decisionReview.summary,
      ...(report.decisionReview.execution?[`即时执行：${report.decisionReview.execution.operation}；第${report.decisionReview.execution.time}秒；队列状态人数${report.decisionReview.execution.beforeQueue}→${report.decisionReview.execution.afterQueue}。队列减少可能来自改道，不代表等待改善。`]:['没有匹配的已验证执行回执。']),
      ...report.decisionReview.citations.map(c=>`原文：${c.quote}\n来源：${c.title}；${c.page?`PDF第${c.page}页`:'官方网页'}；${c.clause??'条款待核实'}；${c.url??'无来源链接'}`),
      ...report.decisionReview.risks.map(r=>`风险：${r}`),...report.decisionReview.unknowns.map(u=>`未知或限制：${u}`),
      '启用不等于就绪；任务下达不等于到岗。模拟不预测现实事故概率。',
    ]:[]),
    zh.ui.reportLimit,
    zh.disclaimer,
  ].join("\n\n");
}
export function downloadText(
  name: string,
  text: string,
  type = "text/markdown;charset=utf-8",
) {
  const url = URL.createObjectURL(new Blob([text], { type })),
    a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
export function intelligenceReportEvidence(items:EvidenceItem[]):Evidence[]{
  return items.map(e=>({...toLegacyEvidence(e),summary:`${e.relevantFinding}\n${e.relevanceToScenario}\n司法辖区：${e.jurisdiction??'未知'}；${aiText.peer[e.peerReviewStatus]}。\n${e.limitations.join(' ')}`}));
}
