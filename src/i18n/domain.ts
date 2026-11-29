import type {
  Analysis,
  DecisionContext,
  Evidence,
  Proposal,
} from "../types/decision";
import type { DecisionId, SimEvent } from "../types/simulation";
import { zh } from "./zh";
export const decisionText = (rain = true) => ({
  "add-lane": {
    recommendedAction: "启用第二条室内签到通道",
    effect: "增加一个并行签到服务点，分流现有签到需求。",
    reasoning: rain
      ? "暴雨关闭室外签到后，人员集中到室内。启用已预留的第二个签到台，并调入一名具备能力的工作人员；工作人员实际到岗后才开始服务。入口宽度与等候空间仍是独立约束。"
      : "若暴雨导致室外签到关闭，可利用预留签到台增加室内服务能力。当前尚未满足执行条件，启用前仍需核实入口、等候空间和人员条件。",
    advantages: ["增加并行签到服务点", "利用室外签到关闭后可调配的工作人员"],
    risks: [
      "排队压力可能转移到主要入口",
      "需要已安装的设备、合格人员及 350 预算单位",
    ],
    assumptions: [
      "备用签到台位于预留位置",
      "负责人已核实通行、无障碍需求及应急通道",
      "可调入一名具备签到能力的室外或备用工作人员",
    ],
    constraint:
      "需关闭室外签到、具备备用签到台和一名可调配人员，并保留至少 350 预算单位。",
  },
  stagger: {
    recommendedAction: "将后续到场人员分批入场",
    effect: "调整尚未到场人员的释放时间，分散后续到场需求。",
    reasoning:
      "只调整尚未到场人员的到达时间，已有室内队列保持不变，签到台的服务速度也不改变。若全部人员已到场，分批措施将无法改变当前队列。",
    advantages: ["将后续需求分散到更长时间", "不需要新增签到设备"],
    risks: ["可能增加入场前的等候时间", "需核实避雨等候区域及通知方式"],
    assumptions: [
      "尚未到场人员能够接收安排变更",
      "具备适当的避雨与受控等候区域",
      "每批人数与间隔是演练参数，不是经认证的安全容量",
    ],
    constraint: "仅对尚未到场人员有效，需核实避雨条件与通知安排。",
  },
  reassign: {
    recommendedAction: "调配工作人员负责入口引导",
    effect: "加强入口引导与观察，同时减少主会场岗位覆盖。",
    reasoning:
      "从主会场调配一名工作人员，步行到入口岗位负责引导与观察。签到台的服务能力不会因此自动提高，主会场引导人员减少后可能出现新的覆盖压力。",
    advantages: ["在入口瓶颈处增加明确的引导岗位", "使用现有工作人员"],
    risks: ["减少主会场的引导与观察岗位", "仅增加引导可能无法解决签到能力不足"],
    assumptions: [
      "主会场负责人同意调整岗位覆盖",
      "工作人员具备新岗位所需能力",
      "引导岗位不得占用或阻塞应急通道",
    ],
    constraint: "需有可调配的主会场工作人员，并核实主会场岗位减少后的影响。",
  },
  reorder: {
    recommendedAction: "先开展不依赖餐饮的环节",
    effect: "缓解流程安排压力，但不增加签到服务能力。",
    reasoning:
      "调整环节顺序以保留不依赖餐饮的活动安排。签到通道、服务速度与原有队列均不会因此改变。",
    advantages: ["降低活动对餐饮到场时间的依赖"],
    risks: ["签到拥堵仍需单独处理"],
    assumptions: ["已有可执行的不依赖餐饮环节"],
    constraint: "需要负责人核实活动流程安排。",
  },
});
export const evidenceText: Record<string, { title: string; summary: string }> =
  {
    "helbing-2000": {
      title: "逃生恐慌的动力学特征模拟",
      summary:
        "作者利用行人行为模型研究拥堵与协调失效的形成机制。原始存档注明对应《自然》期刊论文。此处提供中文内容索引；其模型假设与本项目的网格签到模型不同，不能直接迁移参数或据此预测真实疏散结果。",
    },
    "hillsborough-iopc": {
      title: "希尔斯堡事故：官方调查中的入口管理与监测问题",
      summary:
        "官方调查讨论了入口设施、容量评估、既往拥挤预警、现场监测和指挥沟通方面的问题。本案例用于回顾组织流程与信息共享，不将历史事故中的数值直接用作本项目场地的容量或安全标准。",
    },
    "hse-overview": {
      title: "活动人群安全管理",
      summary: "介绍活动全流程中的职责分工、组织协作、风险控制与持续监测。",
    },
    "hse-assess": {
      title: "评估人群安全风险与识别危险",
      summary: "从到达模式、受众需求、场地适用性与局部拥堵等方面识别活动风险。",
    },
    "hse-controls": {
      title: "实施人群管理措施",
      summary: "讨论分时到达、排队安排、现场引导，以及保持应急通道畅通。",
    },
    "hse-monitor": {
      title: "监测人群状态",
      summary: "观察人员分布与瓶颈位置，并评估工作人员是否有能力兼顾监测职责。",
    },
    "hse-emergency": {
      title: "制定突发事件与应急安排",
      summary: "为事件建立明确职责与相称的应对程序，并做好应急机构协调。",
    },
  };
export const sourceTypeText: Record<Evidence["sourceType"], string> = {
  "Official guidance": zh.ui.official,
  "Research · unverified": zh.ui.research,
  "Case material · unverified": zh.ui.cases,
  "Industry · unverified": zh.ui.industry,
};
export function evidenceView(e: Evidence) {
  return {
    title:
      (/\p{Script=Han}/u.test(e.title)?e.title:undefined) ?? evidenceText[e.id]?.title ??
      `${sourceTypeText[e.sourceType]}：活动人群管理参考`,
    summary:
      evidenceText[e.id]?.summary ??
      (/\p{Script=Han}/u.test(e.summary)
        ? e.summary
        : zh.ui.evidenceLivePending),
    organization:
      e.organization === "UK Health and Safety Executive"
        ? "英国健康与安全执行局"
        : e.organization,
  };
}
export const proposalStatus: Record<Proposal["status"], string> = {
  Recommended: zh.ui.recommended,
  Alternative: zh.ui.alternative,
  "Requires Verification": zh.ui.verification,
};
export const analysisMessages = {
  demo: "本地演示模式：使用确定性规则与内置参考资料，未进行实时网络检索。资料仅供定性分析；论文模型与历史案例的适用性仍需结合场地核实。",
  builtin: "使用内置参考资料，未进行实时检索。",
  searchFailed: "实时检索失败，已回退至内置资料，没有成功获取实时结果。",
  searchSuccess:
    "实时检索已完成；部分发布时间可能缺失，研究与案例内容仍需核验来源。",
  searchPartial: "实时检索部分失败，已保留成功结果，其他内容使用内置资料。",
  aiFailed: "人工智能服务失败或输出未通过校验，已回退至本地规则分析。",
  aiSuccess: "使用人工智能服务解释候选方案；所有数值结果仍由模拟引擎计算。",
  backendFailed:
    "服务不可用或超时，当前使用本地规则与内置参考资料，未进行实时检索。",
};
export function analysisNotice(a: Analysis) {
  return [
    a.aiMode === "openai"
      ? analysisMessages.aiSuccess
      : "当前使用本地规则生成方案说明。",
    a.searchMode === "live"
      ? analysisMessages.searchSuccess
      : a.searchMode === "fallback"
        ? analysisMessages.searchFailed
        : analysisMessages.builtin,
    zh.ui.referenceNote,
  ].join("");
}
export function chineseAnalysis(
  a: Analysis,
  context: DecisionContext,
): Analysis {
  const text = decisionText(context.rain);
  return {
    ...a,
    decisions: a.decisions.map((p) => {
      const copy = text[p.id];
      const strings = [
        p.recommendedAction,
        p.reasoning,
        ...p.advantages,
        ...p.risks,
        ...p.assumptions,
      ];
      return strings.every(isChineseCopy) ? p : { ...p, ...copy };
    }),
  };
}
export function constraintText(reason: string, id?: DecisionId) {
  if (/[一-龥]/.test(reason)) return reason;
  if (reason.includes("Emergency")) return zh.ui.emergencyStopped;
  if (reason.includes("completed"))
    return "本次演练已结束，请重置后再应用方案。";
  if (reason.includes("Already")) return zh.ui.appliedDecision;
  if (reason.includes("already arrived"))
    return "所有参与者均已到场，无法再调整未来到场批次。";
  if (reason.includes("No hall staff")) return "没有可调配的主会场工作人员。";
  return id ? decisionText()[id].constraint : zh.ui.decisionUnavailable;
}
const eventTitles: Record<string, string> = {
  "Campus event initialized": "活动演练已初始化",
  "Heavy rain · outdoor check-in closed": "暴雨：室外签到已关闭",
  "Catering delayed by 40 minutes": "餐饮供应延迟 40 分钟",
  "Program resequenced": "已调整活动环节顺序",
  "Reserve check-in lane requested": "已申请启用备用签到通道",
  "Phased arrivals activated": "已启用分批入场",
  "Hall steward reassigned to entrance": "主会场工作人员调配至入口",
  "Indoor check-in congestion detected": "检测到室内签到拥堵",
  "Entrance bottleneck detected": "检测到入口瓶颈",
  "Reduced hall steward coverage": "主会场岗位覆盖减少",
  "Rehearsal complete": "本次演练完成",
  "Emergency · normal optimization stopped": "紧急情况：普通推演已停止",
};
export function eventView(e: SimEvent) {
  const n = e.detail.match(/\d+/g) ?? [];
  let detail = "";
  switch (e.type) {
    case "rain":
      detail = `室外签到停止，${n[0] ?? "0"} 名仍在等待的参与者重新分配至室内签到。应急通道继续独立保留。`;
      break;
    case "catering":
      detail =
        "餐饮供应推迟 40 分钟。调整环节顺序只能缓解日程压力，不能增加签到能力。";
      break;
    case "congestion":
      detail = `当前有 ${n[0] ?? "0"} 人等待，签到区域内有 ${n[1] ?? "0"} 人。初始流程调整未解决签到队列，需要重新审阅方案。`;
      break;
    case "bottleneck":
      detail = `入口接近区域共有 ${n[0] ?? "0"} 名参与者，入口宽度和占位共同约束通行。`;
      break;
    case "hall-pressure":
      detail =
        "调出工作人员后，主会场人数已超过模型触发阈值，需要复核岗位覆盖。该阈值不是安全容量标准。";
      break;
    case "emergency":
      detail = zh.ui.emergencyStopped;
      break;
    case "staff":
      detail = e.title.includes("Reserve")
        ? "工作人员正在移动至备用签到台，到岗后才开始服务；占用一名工作人员并支出 350 预算单位。"
        : "工作人员正在移动至入口引导岗位，主会场覆盖减少，签到服务速度保持不变。";
      break;
    default:
      detail = e.title.includes("initialized")
        ? "使用固定随机种子创建人员。签到目标时间为 10 分钟，模型参数均可在场景配置中查看。"
        : e.title.includes("complete")
          ? "所有参与者已完成签到并到达主会场，同时餐饮可用时间已到达。"
          : e.title.includes("Phased")
            ? "尚未到场人员按每批 15 人、间隔 90 秒安排，已有队列保持不变；避雨等候条件需人工核实。"
            : "已先安排不依赖餐饮的环节；签到能力和原有队列没有改变。";
  }
  return {
    title:
      eventTitles[e.title] ??
      (e.type === "decision" ? "决策记录已更新" : "模拟状态已更新"),
    detail,
  };
}

export function isChineseCopy(value: string) {
  return (
    /[一-龥]/.test(value) &&
    !/[A-Za-z]{3,}/.test(
      value.replace(/WhatIf AI|OpenAI|Tavily|API|AI|HSE/g, ""),
    )
  );
}
