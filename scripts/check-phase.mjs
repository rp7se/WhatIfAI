import { spawnSync } from "node:child_process";
import { mkdirSync, writeFileSync, appendFileSync, existsSync } from "node:fs";
const phase = process.argv[2];
if (!/^phase[0-6]$/.test(phase ?? ""))
  throw new Error("Expected phase0..phase6");
mkdirSync("artifacts/phase-checks", { recursive: true });
const results = [];
for (const script of ["typecheck", "test", "build"]) {
  const result = spawnSync(
    process.platform === "win32" ? "npm.cmd" : "npm",
    ["run", script],
    {
      encoding: "utf8",
      shell: process.platform === "win32",
      maxBuffer: 12 * 1024 * 1024,
    },
  );
  const output = (result.stdout ?? "") + (result.stderr ?? "");
  writeFileSync(`artifacts/phase-checks/${phase}-${script}.log`, output);
  results.push({ script, code: result.status });
  console.log(`${phase} ${script}: ${result.status === 0 ? "PASS" : "FAIL"}`);
  console.log(
    output
      .trim()
      .split(/\r?\n/)
      .filter((line) => /Tests |Test Files|built in|error TS/.test(line))
      .join("\n"),
  );
  if (result.status !== 0) {
    console.log(output.slice(-10000));
    break;
  }
}
writeFileSync(
  `artifacts/phase-checks/${phase}.json`,
  JSON.stringify({ phase, at: new Date().toISOString(), results }, null, 2),
);
if (!existsSync("docs/SIMULATION_PHASE_RESULTS.md"))
  writeFileSync(
    "docs/SIMULATION_PHASE_RESULTS.md",
    "# 阶段检查记录\n\n每阶段依次运行类型检查、完整测试和生产构建。完整日志在 `artifacts/phase-checks/`。\n",
  );
appendFileSync(
  "docs/SIMULATION_PHASE_RESULTS.md",
  `\n- ${phase}（${new Date().toISOString()}）：${results.map((r) => `${r.script} ${r.code === 0 ? "通过" : "失败"}`).join("；")}。\n`,
);
process.exitCode =
  results.length === 3 && results.every((r) => r.code === 0) ? 0 : 1;
