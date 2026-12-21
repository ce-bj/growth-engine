import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { AiSpark } from "./Icons";
import { countFaqs, generateFaqs, getFaqCategories, planFaqGenerate, resolveFaqCategory } from "../faqStore";
import "./product-ai-workbench.css";

const STEPS = [
  "读取官网的公司信息、主营业务和经营实力",
  "避开已有问题，按页面原文整理高质量问答",
  "自动归类并发布到常见问题",
];

function SuiteBar() {
  return (
    <div
      className="pdp-suite-bar"
      title="产品详情生成、FAQ生成与客户案例生成共享同一套知识画像与 AI 内容生成能力"
    >
      <span className="pdp-fixed-dots" aria-hidden="true">
        <i />
        <i />
      </span>
      <span className="pdp-suite-label">AI 内容生成</span>
      <span className="pdp-suite-sep">·</span>
      <span className="pdp-suite-item">产品详情</span>
      <span className="pdp-suite-sep">/</span>
      <span className="pdp-suite-item is-current">FAQ</span>
      <span className="pdp-suite-sep">/</span>
      <span className="pdp-suite-item">客户案例</span>
    </div>
  );
}

export default function FaqAiDialog({ open, onClose, onBusy }) {
  const categories = getFaqCategories();
  const defaultCategoryId = categories[0]?.id || "";
  const [phase, setPhase] = useState("form");
  const [categoryId, setCategoryId] = useState(defaultCategoryId);
  const [runStep, setRunStep] = useState(0);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [result, setResult] = useState(null);
  const timers = useRef([]);

  function clearTimers() {
    timers.current.forEach((id) => window.clearTimeout(id));
    timers.current = [];
  }

  useEffect(() => {
    if (!open) {
      onBusy?.(false);
      return undefined;
    }
    clearTimers();
    setPhase("form");
    setCategoryId(defaultCategoryId);
    setRunStep(0);
    setElapsedSec(0);
    setResult(null);
    return () => clearTimers();
  }, [open, onBusy, defaultCategoryId]);

  useEffect(() => {
    if (!open) return;
    onBusy?.(phase === "generating");
  }, [open, phase, onBusy]);

  useEffect(() => {
    if (!open || phase !== "generating") return undefined;
    const t0 = Date.now();
    const iv = window.setInterval(() => {
      setElapsedSec(Math.floor((Date.now() - t0) / 1000));
    }, 300);
    return () => window.clearInterval(iv);
  }, [open, phase]);

  useEffect(() => {
    if (!open) return undefined;
    function onKey(e) {
      if (e.key === "Escape" && phase !== "generating") onClose?.();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, phase, onClose]);

  if (!open) return null;

  const plan = planFaqGenerate(undefined, "app");
  const hasCategories = categories.length > 0;
  const canFill = plan.count > 0 && hasCategories;

  function start() {
    if (!canFill || phase === "generating") return;
    const targetCategory = resolveFaqCategory(categoryId);
    clearTimers();
    setPhase("generating");
    setRunStep(0);
    setElapsedSec(0);
    const next = STEPS.map((_, index) =>
      window.setTimeout(() => setRunStep(index + 1), 650 * (index + 1)),
    );
    next.push(
      window.setTimeout(() => {
        const added = generateFaqs("app", targetCategory.id);
        setResult({
          added: added.length,
          published: countFaqs().published,
          category: targetCategory.name,
        });
        setPhase("done");
      }, 650 * STEPS.length + 380),
    );
    timers.current = next;
  }

  function cancelGenerate() {
    clearTimers();
    setPhase("form");
    setRunStep(0);
    setElapsedSec(0);
  }

  const sizeClass = "is-faq";

  return createPortal(
    <div
      className="pdp-modal-backdrop is-center"
      role="dialog"
      aria-modal="true"
      aria-labelledby="faq-ai-title"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && phase !== "generating") onClose?.();
      }}
    >
      <div className={`pdp-modal ${sizeClass}`}>
        {/* Header */}
        <header className="pdp-modal-head">
          <div className="pdp-head-left">
            <AiSpark />
            <h2 id="faq-ai-title" className="pdp-head-title">
              AI生成FAQ
            </h2>
          </div>
          <div className="pdp-head-right">
            {phase !== "generating" && (
              <button
                type="button"
                className="pdp-icon-close"
                aria-label="关闭"
                onClick={onClose}
              >
                ×
              </button>
            )}
          </div>
        </header>

        {/* Stage 1: Form */}
        {phase === "form" && (
          <form
            className="pdp-faq-form-wrap"
            onSubmit={(event) => {
              event.preventDefault();
              start();
            }}
          >
            <div className="pdp-modal-body">
              <div className="pdp-form-stack">
                <div className="pdp-faq-stat" aria-label="当前已发布 FAQ">
                  <span>已发布 FAQ</span>
                  <strong>{plan.published} 条</strong>
                </div>

                <div className="pdp-field">
                  <span className="pdp-label">补充方式</span>
                  <label className="pdp-faq-choice">
                    <input type="radio" name="faq-fill" checked readOnly />
                    <span>
                      <strong>增量补充至 20 条</strong>
                      <em>
                        在现有问答基础上继续补充，保留已有已发布问答与草稿，新生成的问答将直接发布到常见问题。
                      </em>
                    </span>
                  </label>
                </div>

                <div className="pdp-field">
                  <label className="pdp-label" htmlFor="faq-target-category">
                    发布至分类
                  </label>
                  <select
                    id="faq-target-category"
                    className="pdp-select pdp-faq-select"
                    value={categoryId}
                    onChange={(event) => setCategoryId(event.target.value)}
                  >
                    {categories.length > 0 ? (
                      categories.map((cat) => (
                        <option key={cat.id} value={cat.id}>
                          {cat.name}
                        </option>
                      ))
                    ) : (
                      <option value="">暂无分类</option>
                    )}
                  </select>
                </div>

                <div className="pdp-field">
                  <span className="pdp-label">参考资料与知识画像</span>
                  <p className="pdp-faq-ref">
                    自动读取官网的公司信息、产品与主营业务、资质荣誉、客户案例、服务网络与售后承诺，避免与已有问答重复。
                  </p>
                </div>
              </div>
            </div>

            <footer className="pdp-modal-foot">
              <div className="pdp-foot-note">
                <SuiteBar />
              </div>
              <div className="pdp-foot-actions">
                <button type="button" className="pdp-btn" onClick={onClose}>
                  取消
                </button>
                <span className="faq-ai-submit-wrap">
                  <button
                    type="submit"
                    className="pdp-btn is-primary"
                    disabled={!canFill}
                  >
                    开始生成 FAQ
                  </button>
                  {!canFill && (
                    <span className="faq-ai-submit-tip" role="tooltip">
                      {!hasCategories
                        ? "当前常见问题应用下暂无分类，请先在分类管理中新建分类。"
                        : "当前已发布FAQ已满20条，暂不可继续生成。"}
                    </span>
                  )}
                </span>
              </div>
            </footer>
          </form>
        )}

        {/* Stage 2: Generating */}
        {phase === "generating" && (
          <>
            <div className="pdp-modal-body">
              <div className="pdp-loading-state">
                <div className="pdp-gen-head">
                  <span className="pdp-spinner" aria-hidden="true" />
                  <div className="pdp-gen-title">正在生成常见问题</div>
                </div>
                <div className="pdp-gen-time">{elapsedSec}s</div>
                <div className="pdp-step-list">
                  {STEPS.map((step, index) => {
                    const done = runStep > index;
                    const active = runStep === index;
                    return (
                      <div
                        key={step}
                        className={`pdp-step-row${done ? " is-done" : active ? " is-active" : ""}`}
                      >
                        <span className="pdp-step-dot" />
                        <span>{step}</span>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
            <footer className="pdp-modal-foot">
              <div className="pdp-foot-note">
                <SuiteBar />
              </div>
              <div className="pdp-foot-actions">
                <button type="button" className="pdp-btn" onClick={cancelGenerate}>
                  停止生成
                </button>
              </div>
            </footer>
          </>
        )}

        {/* Stage 3: Done */}
        {phase === "done" && result && (
          <>
            <div className="pdp-modal-body">
              <div className="pdp-faq-done">
                <span className="pdp-faq-done-badge" aria-hidden="true">✓</span>
                <h3>已补充并发布 {result.added} 条 FAQ 至「{result.category}」</h3>
                <p>
                  常见问题列表中现在共有 {result.published} 条已发布问答，已自动避开重复条目。
                </p>
              </div>
            </div>
            <footer className="pdp-modal-foot">
              <div className="pdp-foot-note">
                <SuiteBar />
              </div>
              <div className="pdp-foot-actions">
                <button type="button" className="pdp-btn is-primary" onClick={onClose}>
                  完成
                </button>
              </div>
            </footer>
          </>
        )}
      </div>
    </div>,
    document.body,
  );
}
