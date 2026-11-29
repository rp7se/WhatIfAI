import type { Snapshot } from "../types/simulation";
import { Panel, Status } from "./ui";
import { zh } from "../i18n/zh";
import { zoneName } from "./CausalityGraph";
export function WorldDiagnostics({ snapshot: s }: { snapshot: Snapshot }) {
  const names: Record<string, string> = {
    indoor: "室内签到台",
    outdoor: "室外签到台",
    extra: "备用签到台",
    hall: "主会场",
    guide: "入口引导",
    security: "安保",
    control: "活动指挥",
    spare: "备用岗位",
  };
  return (
    <Panel title="世界状态与指标明细">
      <p className="muted small">
        排队 {s.metrics.waiting} 人 · 前往签到点 {s.metrics.movingToQueue} 人 ·
        正在签到 {s.metrics.inService} 人 · 未完成签到{" "}
        {s.metrics.awaitingCheckIn}{" "}
        人。平均签到等待只统计已完成样本，签到前服务中断按实际非服务时间累计。
      </p>
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>区域</th>
              <th>参与者</th>
              <th>全部人员</th>
              <th>可通行面积</th>
              <th>人员密度</th>
              <th>模拟占格率</th>
              <th>认证容量</th>
            </tr>
          </thead>
          <tbody>
            {Object.entries(s.metrics.zoneAreaSquareMeters).map(
              ([id, area]) => (
                <tr key={id}>
                  <td>{zoneName(id)}</td>
                  <td>{s.metrics.zoneOccupancy[id] ?? 0}</td>
                  <td>{s.metrics.zonePopulation[id] ?? 0}</td>
                  <td>{area} 平方米</td>
                  <td>
                    {s.metrics.zoneDensity[id] === null
                      ? "未知"
                      : `${s.metrics.zoneDensity[id].toFixed(3)} 人/平方米`}
                  </td>
                  <td>
                    {s.metrics.zoneOccupancyRate[id] === null
                      ? "未知"
                      : `${s.metrics.zoneOccupancyRate[id].toFixed(1)}%`}
                  </td>
                  <td>未知</td>
                </tr>
              ),
            )}
          </tbody>
        </table>
      </div>
      <p className="notice">
        示范网格假设每格为 1 米 × 1
        米，每名人员占一格；占格率是已占用可通行格数除以区域可通行格数，不是安全容量比例。真实场地面积和认证容量尚未校准。
      </p>
      <div className="two-columns">
        <div>
          <h3>签到服务站</h3>
          {s.serviceStations.map((station) => (
            <div className="station-state" key={station.id}>
              <strong>{names[station.id]}</strong>
              <Status
                tone={
                  !station.enabled
                    ? "neutral"
                    : station.ready
                      ? "success"
                      : "warning"
                }
              >
                {!station.enabled
                  ? "已关闭"
                  : station.ready
                    ? "人员已到岗"
                    : "等待人员到岗"}
              </Status>
              <small>
                队列预约 {station.queue.length} 人 · 服务进度 {station.progress}
                /{station.serviceSeconds} 秒 ·{" "}
                {station.equipmentAvailable ? "设备可用" : "设备不可用"}
              </small>
            </div>
          ))}
        </div>
        <div>
          <h3>工作人员任务分配</h3>
          {Object.entries(s.metrics.staffAssignments).map(([id, agents]) => (
            <div className="station-state" key={id}>
              <strong>{names[id] ?? zh.ui.staff}</strong>
              <span>{agents.length} 人</span>
              <small>{agents.join("、")}</small>
            </div>
          ))}
        </div>
      </div>
    </Panel>
  );
}
