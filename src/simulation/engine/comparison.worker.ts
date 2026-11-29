import { compareRuns, type ComparisonRequest } from "./comparison";
self.onmessage = async (event: MessageEvent<ComparisonRequest>) => {
  try {
    const run = compareRuns(event.data);
    let next = run.next();
    while (!next.done) {
      self.postMessage({ type: "progress", progress: next.value });
      await new Promise((resolve) => setTimeout(resolve, 0));
      next = run.next();
    }
    self.postMessage({ type: "result", result: next.value });
  } catch (error) {
    self.postMessage({
      type: "error",
      error: error instanceof Error ? error.message : "Comparison failed",
    });
  }
};
