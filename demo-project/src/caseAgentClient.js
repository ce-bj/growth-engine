const CASE_AGENT_PORT = 8791;

export function caseAgentBase() {
  const host = window.location.hostname || "127.0.0.1";
  return `http://${host}:${CASE_AGENT_PORT}`;
}

export async function fetchCaseAgentHealth() {
  const response = await fetch(`${caseAgentBase()}/health`, {
    signal: AbortSignal.timeout(4000),
  });
  if (!response.ok) throw new Error("客户案例 Agent 健康检查失败");
  return response.json();
}

export async function fetchCaseActivity(traceId, after = 0, peek = false) {
  const query = peek ? "peek=1" : `after=${after}`;
  const response = await fetch(
    `${caseAgentBase()}/api/customer-case/trace/${encodeURIComponent(traceId)}?${query}`,
    { signal: AbortSignal.timeout(4000) },
  );
  if (!response.ok) return { seq: after, lines: [] };
  return response.json();
}

export async function runCustomerCaseAgent(payload) {
  let response;
  try {
    response = await fetch(`${caseAgentBase()}/api/customer-case/run`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(180000),
    });
  } catch (error) {
    if (error?.name === "TimeoutError") {
      throw new Error("真实 Agent 超过 3 分钟还没有返回，请再试一次");
    }
    throw new Error("没有连上客户案例 Agent（8791）。请确认本机服务已启动");
  }
  let data = {};
  try {
    data = await response.json();
  } catch {
    data = {};
  }
  if (!response.ok || data.ok === false) {
    throw new Error(data.error || `客户案例 Agent 调用失败（${response.status}）`);
  }
  return data;
}
