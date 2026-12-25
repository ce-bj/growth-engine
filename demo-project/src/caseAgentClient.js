function chatApiUrl() {
  if (import.meta.env.VITE_CHAT_API_URL) return import.meta.env.VITE_CHAT_API_URL;
  const host = typeof window !== "undefined" ? window.location.hostname : "";
  if (host && host !== "localhost" && host !== "127.0.0.1") {
    return `http://${host}:8787/api/chat`;
  }
  return "http://127.0.0.1:8787/api/chat";
}

export function caseAgentBase() {
  return `${chatApiUrl().replace(/\/api\/chat\/?$/, "")}/api/customer-case`;
}

export function resolveCaseAssetUrl(urlOrPath) {
  const raw = String(urlOrPath || "").trim();
  if (!raw) return "";
  if (/^(https?:|data:|blob:)/i.test(raw)) return raw;
  if (raw.startsWith("/api/customer-case/")) {
    return `${chatApiUrl().replace(/\/api\/chat\/?$/, "")}${raw}`;
  }
  return `${caseAgentBase()}${raw.startsWith("/") ? raw : `/${raw}`}`;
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
    `${caseAgentBase()}/trace/${encodeURIComponent(traceId)}?${query}`,
    { signal: AbortSignal.timeout(4000) },
  );
  if (!response.ok) return { seq: after, lines: [] };
  return response.json();
}

export async function uploadAndParseCaseFiles(files, { includeText = false } = {}) {
  const formData = new FormData();
  Array.from(files || []).forEach((file) => {
    formData.append("files", file, file.name);
  });
  const query = includeText ? "?includeText=1" : "";
  let response;
  try {
    response = await fetch(`${caseAgentBase()}/parse-files${query}`, {
      method: "POST",
      body: formData,
      signal: AbortSignal.timeout(45000),
    });
  } catch (error) {
    if (error?.name === "TimeoutError") {
      throw new Error("文件解析超时，请缩小文件体积后重试");
    }
    throw new Error("未连上文档解析服务");
  }
  let data = {};
  try {
    data = await response.json();
  } catch {
    data = {};
  }
  if (!response.ok || data.ok === false) {
    throw new Error(data.error || `文件解析失败（${response.status}）`);
  }
  return data;
}

export async function deleteParsedCaseFile(fileId) {
  if (!fileId) return;
  try {
    await fetch(`${caseAgentBase()}/files/${encodeURIComponent(fileId)}`, {
      method: "DELETE",
      signal: AbortSignal.timeout(5000),
    });
  } catch {
    // 清理失败不阻塞前端操作
  }
}

export async function analyzeCaseMaterial(payload) {
  let response;
  try {
    response = await fetch(`${caseAgentBase()}/analyze-material`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(75000),
    });
  } catch (error) {
    if (error?.name === "TimeoutError") {
      throw new Error("资料识别超时，请重试");
    }
    throw new Error("未连上客户案例服务");
  }
  let data = {};
  try {
    data = await response.json();
  } catch {
    data = {};
  }
  if (!response.ok || data.ok === false) {
    throw new Error(data.error || `资料识别失败（${response.status}）`);
  }
  return data;
}

export async function runCustomerCaseAgent(payload) {
  let response;
  try {
    response = await fetch(`${caseAgentBase()}/run`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(180000),
    });
  } catch (error) {
    if (error?.name === "TimeoutError") {
      throw new Error("真实 Agent 超过 3 分钟还没有返回，请再试一次");
    }
    throw new Error("没有连上客户案例 Agent。请确认本站的对话服务已启动");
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

export async function rerenderCustomerCase(payload) {
  let response;
  try {
    response = await fetch(`${caseAgentBase()}/rerender`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(8000),
    });
  } catch {
    throw new Error("重绘样式失败，未连上客户案例服务");
  }
  let data = {};
  try {
    data = await response.json();
  } catch {
    data = {};
  }
  if (!response.ok || data.ok === false) {
    throw new Error(data.error || `重绘样式失败（${response.status}）`);
  }
  return data;
}
