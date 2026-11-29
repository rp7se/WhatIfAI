import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
} from "recharts";
import type { MetricsSample } from "../types/simulation";
import { zh } from "../i18n/zh";
export function TrendChart({ history }: { history: MetricsSample[] }) {
  return (
    <div className="trend-chart" role="img" aria-label={zh.ui.queueTrend}>
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={history}>
          <CartesianGrid stroke="#e8edf3" vertical={false} />
          <XAxis
            dataKey="time"
            tickFormatter={(v) => `${Math.floor(v / 60)}${zh.ui.minute}`}
            tick={{ fill: "#718096", fontSize: 12 }}
            axisLine={false}
            tickLine={false}
          />
          <YAxis
            width={38}
            tick={{ fill: "#718096", fontSize: 12 }}
            axisLine={false}
            tickLine={false}
          />
          <Tooltip
            contentStyle={{
              background: "#fff",
              border: "1px solid #dce3ec",
              borderRadius: 6,
              color: "#263449",
            }}
            labelFormatter={(v) =>
              `${(Number(v) / 60).toFixed(1)} ${zh.ui.minute}`
            }
          />
          <Area
            type="monotone"
            dataKey="queue"
            name={zh.ui.waitingSeries}
            stroke="#2455a4"
            fill="#eaf0fb"
            strokeWidth={2}
            isAnimationActive={false}
          />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}
