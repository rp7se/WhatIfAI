import { analysisMessages } from "../../src/i18n/domain";
import { z } from "zod";
import type { Evidence } from "../../src/types/decision";
import { BUILTIN_EVIDENCE } from "../../src/services/decision/localAnalysis";
const SearchResponse = z.object({
  results: z.array(
    z.object({
      title: z.string(),
      url: z.url(),
      content: z.string().default(""),
      published_date: z.string().nullish(),
    }),
  ),
});
let cached:
  | {
      time: number;
      value: {
        evidence: Evidence[];
        mode: "live" | "fallback" | "built-in";
        notice: string;
      };
    }
  | undefined;
export function clearEvidenceCache() {
  cached = undefined;
}
function classify(url: string): Pick<Evidence, "organization" | "sourceType"> {
  const host = new URL(url).hostname.toLowerCase();
  if (
    (host === "hse.gov.uk" || host.endsWith(".hse.gov.uk")) &&
    new URL(url).pathname.startsWith("/event-safety/")
  )
    return {
      organization: "UK Health and Safety Executive",
      sourceType: "Official guidance",
    };
  if (
    (host === "gov.uk" || host.endsWith(".gov.uk")) &&
    new URL(url).pathname.includes("/guidance/")
  )
    return { organization: host, sourceType: "Official guidance" };
  if (["europepmc.org", "pubmed.ncbi.nlm.nih.gov", "doi.org"].includes(host))
    return { organization: host, sourceType: "Research · unverified" };
  return { organization: host, sourceType: "Industry · unverified" };
}
export async function retrieveEvidence(): Promise<{
  evidence: Evidence[];
  mode: "live" | "fallback" | "built-in";
  notice: string;
}> {
  if (!process.env.TAVILY_API_KEY)
    return {
      evidence: BUILTIN_EVIDENCE,
      mode: "built-in",
      notice: analysisMessages.builtin,
    };
  if (cached && Date.now() - cached.time < 90000) return cached.value;
  const queries = [
    {
      query:
        "中国 突发事件应对法 公共场所人员聚集安全管理 校园迎新 应急准备",
      include_domains: ["www.gov.cn", "mem.gov.cn", "flk.npc.gov.cn"],
    },
    {
      query:
        "中国气象局 暴雨预警信号 防御指南 高等学校消防安全管理规定",
      include_domains: ["cma.gov.cn", "moe.gov.cn"],
    },
    {
      query: "中国 校园 人流排队 风险 官方案例 研究 补充参考",
      include_domains: ["hse.gov.uk", "gov.uk"],
    },
  ];
  const responses = await Promise.allSettled(
    queries.map(async (q) => {
      const r = await fetch("https://api.tavily.com/search", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${process.env.TAVILY_API_KEY}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          ...q,
          max_results: 3,
          search_depth: "basic",
          include_answer: false,
          include_published_date: true,
        }),
        signal: AbortSignal.timeout(20000),
      });
      if (!r.ok) throw new Error(`Search HTTP ${r.status}`);
      return SearchResponse.parse(await r.json()).results;
    }),
  );
  const results = responses.flatMap((r) =>
    r.status === "fulfilled" ? r.value : [],
  );
  const seen = new Set(BUILTIN_EVIDENCE.map((e) => e.url));
  const live: Evidence[] = [];
  for (const result of results) {
    if (!result.url.startsWith("https://") || seen.has(result.url)) continue;
    seen.add(result.url);
    live.push({
      id: `live-${live.length + 1}`,
      title: result.title.slice(0, 300),
      url: result.url,
      ...classify(result.url),
      summary: result.content.slice(0, 1000),
      publishedAt: result.published_date ?? null,
      retrievedAt: new Date().toISOString(),
      mode: "live",
    });
  }
  const failed = responses.filter((r) => r.status === "rejected").length;
  const value = {
    evidence: [...BUILTIN_EVIDENCE, ...live].sort(
      (a, b) =>
        Number(b.sourceType === "Official guidance") -
        Number(a.sourceType === "Official guidance"),
    ),
    mode: (failed === 3 ? "fallback" : "live") as "fallback" | "live",
    notice:
      failed === 3
        ? analysisMessages.searchFailed
        : failed
          ? analysisMessages.searchPartial
          : analysisMessages.searchSuccess,
  };
  cached = { time: Date.now(), value };
  return value;
}
