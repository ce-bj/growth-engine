import { useEffect, useRef, useState } from "react";
import { getCase, saveCase } from "../customerCaseStore";
import { formatNow } from "../caseStudyEngine";
import CaseAiDialog from "./CaseAiDialog";
import { AiSpark } from "./Icons";
import "./customer-case.css";

const TABS = [
  ["setting", "设置"],
  ["seo", "SEO"],
  ["tag", "标签"],
  ["related", "相关"],
];

const PC_PAGE_OPTIONS = [
  ["", "请选择PC站展示页面"],
  ["default", "案例详情默认模板"],
  ["wide", "全宽案例模板"],
];

function blankCase() {
  return {
    id: "",
    status: "draft",
    name: "",
    summary: "",
    categories: [],
    publishedAt: "",
    visible: true,
    views: "0",
    realViews: 0,
    access: "all",
    page: "",
    cover: false,
    body: "<h3>项目背景</h3><p></p><h3>问题分析</h3><ol><li></li><li></li></ol>",
    seoTitle: "",
    keywords: "",
    seoDesc: "",
  };
}

function loadCase(caseId) {
  if (!caseId || caseId === "new") return blankCase();
  const found = getCase(caseId);
  if (!found) return blankCase();
  return { ...found, categories: [...(found.categories || [])] };
}

function RoadThumb() {
  return (
    <svg className="ccase-thumb" viewBox="0 0 160 110" aria-hidden>
      <defs>
        <linearGradient id="ccase-sky" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#c5dff6" />
          <stop offset="1" stopColor="#e7f4e4" />
        </linearGradient>
      </defs>
      <rect width="160" height="110" fill="url(#ccase-sky)" />
      <ellipse cx="28" cy="72" rx="30" ry="22" fill="#2f7d3e" />
      <ellipse cx="78" cy="64" rx="34" ry="26" fill="#3f9350" />
      <ellipse cx="128" cy="70" rx="36" ry="24" fill="#2c7440" />
      <path d="M78 110 96 46 122 110Z" fill="#7d838a" />
      <path d="M88 110 100 52 112 110Z" fill="#e4e8ec" />
      <path d="M96 58c8 10 10 24 8 40" fill="none" stroke="#f4f7f2" strokeWidth="2" />
    </svg>
  );
}

function TabIcon({ name }) {
  const common = { width: 18, height: 18, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 1.7, "aria-hidden": true };
  if (name === "setting") {
    return (
      <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden>
        <path d="M19.14 12.94c.04-.31.06-.63.06-.94s-.02-.63-.06-.94l2.03-1.58a.5.5 0 0 0 .12-.64l-1.92-3.32a.5.5 0 0 0-.6-.22l-2.39.96a7.07 7.07 0 0 0-1.63-.94l-.36-2.54A.5.5 0 0 0 13.9 2h-3.8a.5.5 0 0 0-.49.42l-.36 2.54c-.59.24-1.13.55-1.63.94l-2.39-.96a.5.5 0 0 0-.6.22L2.71 8.48a.5.5 0 0 0 .12.64L4.86 10.7c-.04.31-.06.63-.06.94s.02.63.06.94L2.83 14.16a.5.5 0 0 0-.12.64l1.92 3.32c.14.24.43.34.69.22l2.39-.96c.5.39 1.04.7 1.63.94l.36 2.54c.05.24.25.42.49.42h3.8c.24 0 .44-.18.49-.42l.36-2.54c.59-.24 1.13-.55 1.63-.94l2.39.96c.26.12.55.02.69-.22l1.92-3.32a.5.5 0 0 0-.12-.64l-2.03-1.58zM12 15.5A3.5 3.5 0 1 1 12 8.5a3.5 3.5 0 0 1 0 7z" />
      </svg>
    );
  }
  if (name === "seo") {
    return (
      <svg {...common}>
        <circle cx="11" cy="11" r="6.5" />
        <path d="M16 16l5 5M8.5 11h5M11 8.5v5" />
      </svg>
    );
  }
  if (name === "tag") {
    return (
      <svg {...common}>
        <path d="M3 12V4h8l10 10-8 8z" />
        <circle cx="8" cy="8" r="1.2" fill="currentColor" stroke="none" />
      </svg>
    );
  }
  return (
    <svg {...common}>
      <path d="M10 13a5 5 0 0 0 7.5.5l2-2a5 5 0 0 0-7-7l-1.2 1.2" />
      <path d="M14 11a5 5 0 0 0-7.5-.5l-2 2a5 5 0 0 0 7 7l1.2-1.2" />
    </svg>
  );
}

function IconButton({ title, children, onClick }) {
  return (
    <button
      type="button"
      className="ccase-ico"
      title={title}
      aria-label={title}
      onMouseDown={(event) => event.preventDefault()}
      onClick={onClick}
    >
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        {children}
      </svg>
    </button>
  );
}

export default function CustomerCaseEdit({
  caseId,
  onBack,
  phaseMode: controlledPhaseMode,
  onPhaseModeChange,
}) {
  const [innerPhaseMode, setInnerPhaseMode] = useState("v2");
  const phaseMode = controlledPhaseMode || innerPhaseMode;
  const setPhaseMode = (next) => {
    setInnerPhaseMode(next);
    onPhaseModeChange?.(next);
  };
  const isV2 = phaseMode === "v2";
  const [form, setForm] = useState(() => loadCase(caseId));
  const [tab, setTab] = useState("setting");
  const [sideFold, setSideFold] = useState(false);
  const [pageMenuOpen, setPageMenuOpen] = useState(false);
  const [addingCat, setAddingCat] = useState(false);
  const [catText, setCatText] = useState("");
  const [wide, setWide] = useState(false);
  const [phone, setPhone] = useState(false);
  const [bilingual, setBilingual] = useState(false);
  const [preview, setPreview] = useState(false);
  const [toast, setToast] = useState("");
  const [aiOpen, setAiOpen] = useState(false);
  const [aiEngine, setAiEngine] = useState("local");
  const [aiUpdatedMeta, setAiUpdatedMeta] = useState(false);
  const editorRef = useRef(null);
  const fileRef = useRef(null);
  const savedId = useRef(form.id);

  useEffect(() => {
    const next = loadCase(caseId);
    savedId.current = next.id;
    setForm(next);
  }, [caseId]);

  useEffect(() => {
    if (!toast) return undefined;
    const timer = window.setTimeout(() => setToast(""), 2200);
    return () => window.clearTimeout(timer);
  }, [toast]);

  function patch(partial) {
    setForm((current) => ({ ...current, ...partial }));
  }

  function run(command, value) {
    editorRef.current?.focus();
    document.execCommand(command, false, value);
  }

  function commitCat() {
    const text = catText.trim();
    if (text && !form.categories.includes(text)) {
      patch({ categories: [...form.categories, text] });
    }
    setCatText("");
    setAddingCat(false);
  }

  function save() {
    const name = form.name.trim();
    if (!name) {
      setToast("请填写案例名称");
      return;
    }
    const saved = saveCase({
      ...form,
      id: savedId.current,
      name,
      body: editorRef.current?.innerHTML || form.body,
      seoTitle: form.seoTitle || name,
    });
    if (!saved) {
      setToast("保存失败");
      return;
    }
    savedId.current = saved.id;
    setForm({ ...saved, categories: [...saved.categories] });
    setToast("已保存");
  }

  const previewHtml = editorRef.current?.innerHTML || form.body;

  return (
    <div className={`ccase-edit${wide ? " is-wide" : ""}`}>
      <header className="ccase-top">
        <button type="button" className="ccase-back" onClick={onBack}>
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
            <path d="M15 5 8 12l7 7" />
          </svg>
          返回
        </button>
        <strong>编辑 数据</strong>
        <div className="ccase-phase-tabs" role="tablist" aria-label="版本切换" style={{ marginLeft: "auto" }}>
          <button
            type="button"
            role="tab"
            aria-selected={!isV2}
            className={`ccase-phase-tab${!isV2 ? " is-on" : ""}`}
            onClick={() => setPhaseMode("v1")}
          >
            一期
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={isV2}
            className={`ccase-phase-tab${isV2 ? " is-on" : ""}`}
            onClick={() => setPhaseMode("v2")}
          >
            二期
          </button>
        </div>
      </header>
      <div className="ccase-body">
        <aside className={`ccase-side${sideFold ? " is-fold" : ""}`}>
          <div className="ccase-tabs">
            {TABS.map(([id, label]) => (
              <button
                key={id}
                type="button"
                className={`ccase-tab${tab === id ? " is-on" : ""}`}
                onClick={() => {
                  setTab(id);
                  setSideFold(false);
                  if (id === "seo" || id === "tag") setAiUpdatedMeta(false);
                }}
              >
                <TabIcon name={id} />
                {label}
                {aiUpdatedMeta && (id === "seo" || id === "tag") ? (
                  <span className="ccase-tab-dot" title="AI 已同步更新" />
                ) : null}
              </button>
            ))}
          </div>
          <div className="ccase-side-body">
            {tab === "setting" && (
              <>
                <div className="ccase-line">
                  <span>在网站中显示</span>
                  <button
                    type="button"
                    className={`ccase-switch${form.visible ? " is-on" : ""}`}
                    aria-pressed={form.visible}
                    onClick={() => patch({ visible: !form.visible })}
                  >
                    <i />
                  </button>
                </div>
                <div className="ccase-field">
                  <div className="ccase-label">发布时间</div>
                  <label className="ccase-time-input">
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden>
                      <circle cx="12" cy="12" r="8.5" />
                      <path d="M12 7.5v4.8l3 2" />
                    </svg>
                    <input className="ccase-input" value={form.publishedAt} placeholder="立即发布" onChange={(event) => patch({ publishedAt: event.target.value })} />
                  </label>
                </div>
                <div className="ccase-field">
                  <div className="ccase-label">访问量初始值</div>
                  <div className="ccase-views">
                    <input className="ccase-input" value={form.views} onChange={(event) => patch({ views: event.target.value })} />
                    <span className="ccase-views-real">真实访问量:{form.realViews || 0}</span>
                  </div>
                </div>
                <div className="ccase-field">
                  <div className="ccase-label">详情展示页面</div>
                  <div className="ccase-pc">
                    <span>PC站</span>
                    <div
                      className="ccase-pc-select-wrap"
                      tabIndex={-1}
                      onBlur={(event) => {
                        if (!event.currentTarget.contains(event.relatedTarget)) {
                          setPageMenuOpen(false);
                        }
                      }}
                    >
                      <button
                        type="button"
                        className={`ccase-select ccase-pc-trigger${form.page ? " has-value" : ""}`}
                        aria-expanded={pageMenuOpen}
                        onClick={() => setPageMenuOpen((open) => !open)}
                      >
                        <span>
                          {PC_PAGE_OPTIONS.find(([value]) => value === form.page)?.[1] || "请选择PC站展示页面"}
                        </span>
                        <svg className={`ccase-pc-caret${pageMenuOpen ? " is-open" : ""}`} viewBox="0 0 12 12" aria-hidden>
                          <path d="M2.2 4.2 6 8l3.8-3.8" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
                        </svg>
                      </button>
                      {pageMenuOpen && (
                        <ul className="ccase-pc-menu" role="listbox">
                          {PC_PAGE_OPTIONS.map(([value, label]) => (
                            <li key={value || "empty"}>
                              <button
                                type="button"
                                className={form.page === value ? "is-on" : undefined}
                                onClick={() => {
                                  patch({ page: value });
                                  setPageMenuOpen(false);
                                }}
                              >
                                {label}
                              </button>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  </div>
                </div>
                <div className="ccase-field">
                  <div className="ccase-label-inline">
                    <span>访问权限</span>
                    <span className="ccase-hint">以下访客可以查看此内容</span>
                  </div>
                  <label className={`ccase-radio${form.access !== "specified" ? " is-on" : ""}`}>
                    <input type="radio" checked={form.access !== "specified"} onChange={() => patch({ access: "all" })} />
                    <i className="ccase-radio-dot" aria-hidden />
                    全部访客
                  </label>
                  <label className={`ccase-radio${form.access === "specified" ? " is-on" : " is-muted"}`}>
                    <input type="radio" checked={form.access === "specified"} onChange={() => patch({ access: "specified" })} />
                    <i className="ccase-radio-dot" aria-hidden />
                    指定访客
                  </label>
                  {form.access === "specified" && (
                    <input
                      className="ccase-input"
                      placeholder="请输入会员等级或账号"
                      value={form.visitors || ""}
                      onChange={(event) => patch({ visitors: event.target.value })}
                    />
                  )}
                </div>
              </>
            )}
            {tab === "seo" && (
              <>
                <div className="ccase-field">
                  <div className="ccase-label">SEO标题</div>
                  <input className="ccase-input" value={form.seoTitle} onChange={(event) => patch({ seoTitle: event.target.value })} />
                </div>
                <div className="ccase-field">
                  <div className="ccase-label">关键词</div>
                  <input className="ccase-input" value={form.keywords} onChange={(event) => patch({ keywords: event.target.value })} />
                </div>
                <div className="ccase-field">
                  <div className="ccase-label">描述</div>
                  <textarea className="ccase-area" value={form.seoDesc} onChange={(event) => patch({ seoDesc: event.target.value })} />
                </div>
              </>
            )}
            {tab === "tag" && (
              <div className="ccase-field">
                <div className="ccase-label">标签</div>
                <input
                  className="ccase-input"
                  placeholder="输入标签后回车"
                  onKeyDown={(event) => {
                    if (event.key !== "Enter") return;
                    event.preventDefault();
                    const text = event.currentTarget.value.trim();
                    if (!text) return;
                    const tags = form.tags || [];
                    if (!tags.includes(text)) patch({ tags: [...tags, text] });
                    event.currentTarget.value = "";
                  }}
                />
                <div className="ccase-cats" style={{ marginTop: 8 }}>
                  {(form.tags || []).map((tag) => (
                    <span key={tag} className="ccase-chip">
                      {tag}
                      <button type="button" aria-label={`移除${tag}`} onClick={() => patch({ tags: form.tags.filter((item) => item !== tag) })}>×</button>
                    </span>
                  ))}
                </div>
              </div>
            )}
            {tab === "related" && <div className="ccase-hint">暂无相关内容</div>}
          </div>
          <button
            type="button"
            className="ccase-side-fold"
            aria-label={sideFold ? "展开设置面板" : "收起设置面板"}
            onClick={() => setSideFold((v) => !v)}
          >
            <svg width="10" height="10" viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" aria-hidden>
              {sideFold ? <path d="M4.5 2.2 8.2 6 4.5 9.8" /> : <path d="M7.5 2.2 3.8 6l3.7 3.8" />}
            </svg>
          </button>
        </aside>
        <section className="ccase-main">
          <div className="ccase-form">
            <div className="ccase-row">
              <div className="ccase-k"><span className="ccase-req">*</span>案例名称</div>
              <div className="ccase-v ccase-name-row">
                <input className="ccase-input ccase-field-limit" value={form.name} onChange={(event) => patch({ name: event.target.value })} />
                <button type="button" className="ccase-ai" onClick={() => setToast("标题优化下一步再接")}>AI标题优化</button>
              </div>
            </div>
            <div className="ccase-row">
              <div className="ccase-k">描述</div>
              <div className="ccase-v">
                <textarea className="ccase-area ccase-field-limit" value={form.summary} onChange={(event) => patch({ summary: event.target.value })} />
              </div>
            </div>
            <div className="ccase-row">
              <div className="ccase-k">案例分类</div>
              <div className="ccase-v ccase-cats">
                <div className="ccase-cat-box ccase-field-limit">
                  <div className="ccase-cat-tags">
                    {form.categories.map((category) => (
                      <span key={category} className="ccase-chip">
                        {category}
                        <button
                          type="button"
                          aria-label={`移除${category}`}
                          onClick={() => patch({ categories: form.categories.filter((item) => item !== category) })}
                        >
                          ×
                        </button>
                      </span>
                    ))}
                    {addingCat && (
                      <input
                        className="ccase-cat-input"
                        autoFocus
                        value={catText}
                        placeholder="分类名称"
                        onChange={(event) => setCatText(event.target.value)}
                        onBlur={commitCat}
                        onKeyDown={(event) => {
                          if (event.key === "Enter") {
                            event.preventDefault();
                            commitCat();
                          }
                        }}
                      />
                    )}
                  </div>
                  <div className="ccase-cat-suffix">
                    {form.categories.length > 0 && (
                      <button
                        type="button"
                        className="ccase-cat-clear"
                        aria-label="清空分类"
                        title="清空分类"
                        onClick={() => patch({ categories: [] })}
                      >
                        ×
                      </button>
                    )}
                    <svg className="ccase-cat-caret" viewBox="0 0 12 12" aria-hidden>
                      <path d="M2.2 4.2 6 8l3.8-3.8" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
                    </svg>
                  </div>
                </div>
                <button type="button" className="ccase-link" onClick={() => setAddingCat(true)}>新增分类</button>
              </div>
            </div>
            <div className="ccase-row">
              <div className="ccase-k">图片</div>
              <div className="ccase-v">
                <div
                  className="ccase-drop"
                  onDragOver={(event) => event.preventDefault()}
                  onDrop={(event) => {
                    event.preventDefault();
                    const file = event.dataTransfer.files?.[0];
                    if (!file) return;
                    patch({ cover: URL.createObjectURL(file) });
                  }}
                >
                  <p>可将本地文件拖到此处上传</p>
                  <div className="ccase-tiles">
                    {form.cover ? (
                      <div className="ccase-tile">
                        {typeof form.cover === "string" ? <img src={form.cover} alt="" /> : <RoadThumb />}
                        <button
                          type="button"
                          className="ccase-tile-del"
                          aria-label="移除图片"
                          title="移除图片"
                          onClick={() => patch({ cover: false })}
                        >
                          ×
                        </button>
                      </div>
                    ) : null}
                    <button type="button" className="ccase-tile ccase-plus" aria-label="上传图片" onClick={() => fileRef.current?.click()}>+</button>
                  </div>
                  <input
                    ref={fileRef}
                    type="file"
                    accept="image/*"
                    hidden
                    onChange={(event) => {
                      const file = event.target.files?.[0];
                      if (file) patch({ cover: URL.createObjectURL(file) });
                    }}
                  />
                </div>
              </div>
            </div>
            <div className="ccase-row">
              <div className="ccase-k">案例介绍</div>
              <div className="ccase-v">
                <div className="ccase-intro-bar">
                  <button type="button" className={`ccase-mini is-primary${bilingual ? " is-on" : ""}`} onClick={() => setBilingual((value) => !value)}>双语排版</button>
                  <button type="button" className="ccase-mini" onClick={() => setToast("旧版编辑器仅作入口展示")}>
                    <svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.3" aria-hidden>
                      <rect x="1.5" y="2.2" width="13" height="11.6" rx="1.2" />
                      <path d="M5.5 6v4l3.5-2-3.5-2z" fill="currentColor" stroke="none" />
                    </svg>
                    返回旧版编辑器
                  </button>
                  <button type="button" className={`ccase-mini${wide ? " is-on" : ""}`} onClick={() => setWide((value) => !value)}>
                    <svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" aria-hidden>
                      <path d="M3 5.5h10M10.5 3.5L13 5.5l-2.5 2M13 10.5H3M5.5 8.5L3 10.5l2.5 2" />
                    </svg>
                    切换全览模式
                  </button>
                  <button type="button" className={`ccase-mini${phone ? " is-on" : ""}`} onClick={() => setPhone((value) => !value)}>
                    <svg width="12" height="13" viewBox="0 0 14 16" fill="none" stroke="currentColor" strokeWidth="1.3" aria-hidden>
                      <rect x="2.5" y="1.5" width="9" height="13" rx="1.4" />
                      <circle cx="7" cy="12.2" r="0.7" fill="currentColor" stroke="none" />
                    </svg>
                    手机视图
                  </button>
                  <button type="button" className="ccase-mini is-primary" onClick={() => setToast("工商信息下一步再接")}>获取工商信息</button>
                  <div className="ccase-intro-ai">
                    <button
                      type="button"
                      className="ccase-ai-entry ccase-ai-entry-compact"
                      title="基于现有正文与知识画像，同步优化案例名称、描述与案例介绍"
                      onClick={() => {
                        setAiEngine("local");
                        setAiOpen(true);
                      }}
                    >
                      <AiSpark />
                      客户案例一键优化
                    </button>
                    <button
                      type="button"
                      className="ccase-ai-entry ccase-ai-entry-compact"
                      title="基于现有正文与知识画像，同步优化案例名称、描述与案例介绍"
                      onClick={() => {
                        setAiEngine("real");
                        setAiOpen(true);
                      }}
                    >
                      <AiSpark />
                      客户案例一键优化（真实Agent）
                    </button>
                  </div>
                </div>
              <div className={`ccase-editor-box${phone ? " is-phone" : ""}`}>
                <div className="ccase-ck">
                  <IconButton title="撤销" onClick={() => run("undo")}><path d="M8 8H4v4M4.5 12A8 8 0 1 0 6 6" /></IconButton>
                  <IconButton title="重做" onClick={() => run("redo")}><path d="M16 8h4v4M19.5 12A8 8 0 1 1 18 6" /></IconButton>
                  <IconButton title="查找" onClick={() => setToast("查找下一步再接")}><circle cx="11" cy="11" r="6" /><path d="M16 16l5 5" /></IconButton>
                  <IconButton title="格式刷" onClick={() => run("removeFormat")}><path d="M6 20h4l9-9-4-4-9 9v4zM15 7l4 4" /></IconButton>
                  <IconButton title="清除格式" onClick={() => run("removeFormat")}><path d="M5 7h14M9 7V5h6v2M8 7l1 12h6l1-12" /></IconButton>
                  <IconButton title="标题" onClick={() => run("formatBlock", "h3")}><path d="M6 5v14M18 5v14M6 12h12" /></IconButton>
                  <IconButton title="加粗" onClick={() => run("bold")}><path d="M7 5h6a3.5 3.5 0 0 1 0 7H7zm0 7h7a3.5 3.5 0 0 1 0 7H7z" /></IconButton>
                  <IconButton title="斜体" onClick={() => run("italic")}><path d="M10 5h8M6 19h8M14 5 10 19" /></IconButton>
                  <IconButton title="下划线" onClick={() => run("underline")}><path d="M7 5v8a5 5 0 0 0 10 0V5M5 21h14" /></IconButton>
                  <input className="ccase-color" type="color" aria-label="文字颜色" onChange={(event) => run("foreColor", event.target.value)} />
                  <IconButton title="左对齐" onClick={() => run("justifyLeft")}><path d="M4 7h16M4 12h10M4 17h16" /></IconButton>
                  <IconButton title="无序列表" onClick={() => run("insertUnorderedList")}><path d="M9 7h11M9 12h11M9 17h11M5 7h.01M5 12h.01M5 17h.01" /></IconButton>
                  <IconButton title="有序列表" onClick={() => run("insertOrderedList")}><path d="M10 7h10M10 12h10M10 17h10M4 7h2M4 12h2M4 17h2" /></IconButton>
                  <IconButton title="图片" onClick={() => fileRef.current?.click()}><rect x="4" y="6" width="16" height="12" rx="1" /><circle cx="9" cy="11" r="1.3" /><path d="m4 16 5-4 4 3 3-2 4 3" /></IconButton>
                  <IconButton title="表格" onClick={() => run("insertHTML", "<table border='1' style='border-collapse:collapse;width:100%'><tr><td>&nbsp;</td><td>&nbsp;</td></tr></table>")}><path d="M4 6h16v12H4zM4 10h16M4 14h16M10 6v12" /></IconButton>
                  <IconButton title="引用" onClick={() => run("formatBlock", "blockquote")}><path d="M7 16h4v-4c0-3-2-5-4-6M16 16h4v-4c0-3-2-5-4-6" /></IconButton>
                  <IconButton title="链接" onClick={() => {
                    const url = window.prompt("链接地址", "https://");
                    if (url) run("createLink", url);
                  }}><path d="M9 12a4 4 0 0 1 0-6l2-2a4 4 0 0 1 6 6l-1 1M15 12a4 4 0 0 1 0 6l-2 2a4 4 0 0 1-6-6l1-1" /></IconButton>
                  <IconButton title="分割线" onClick={() => run("insertHorizontalRule")}><path d="M4 12h16" /></IconButton>
                  <IconButton title="源码" onClick={() => setToast("源码模式下一步再接")}><path d="m8 8-4 4 4 4M16 8l4 4-4 4" /></IconButton>
                </div>
                <div className="ccase-ck">
                  <IconButton title="居中" onClick={() => run("justifyCenter")}><path d="M4 7h16M7 12h10M4 17h16" /></IconButton>
                  <IconButton title="右对齐" onClick={() => run("justifyRight")}><path d="M4 7h16M10 12h10M4 17h16" /></IconButton>
                  <IconButton title="减少缩进" onClick={() => run("outdent")}><path d="M4 7h16M10 12h10M4 17h16M8 10 5 12l3 2" /></IconButton>
                  <IconButton title="增加缩进" onClick={() => run("indent")}><path d="M4 7h16M10 12h10M4 17h16M4 10l3 2-3 2" /></IconButton>
                  <IconButton title="删除线" onClick={() => run("strikeThrough")}><path d="M4 12h16M8 7c1-2 7-2 8 0M8 17c1 2 7 2 8 0" /></IconButton>
                  <IconButton title="特殊符号" onClick={() => run("insertText", "Ω")}><path d="M8 8c0 6 8 6 8 0M7 16h10" /></IconButton>
                  <IconButton title="锚点" onClick={() => run("insertText", "#")}><path d="M12 4v16M8 8a4 4 0 1 0 8 0c0 4-8 4-8 8a4 4 0 1 0 8 0" /></IconButton>
                  <IconButton title="上标" onClick={() => run("superscript")}><path d="M5 16 10 6l5 10M7 12h6M16 5h4" /></IconButton>
                  <IconButton title="下标" onClick={() => run("subscript")}><path d="M5 8 10 18l5-10M7 12h6M16 16h4" /></IconButton>
                </div>
                <div className={bilingual ? "ccase-bi" : undefined}>
                  <div
                    key={caseId || "new"}
                    ref={editorRef}
                    className="ccase-editor"
                    contentEditable
                    suppressContentEditableWarning
                    dangerouslySetInnerHTML={{ __html: form.body || "" }}
                  />
                  {bilingual && (
                    <div className="ccase-bi-en">
                      <b>英文</b>
                      英文对照排版下一步再接。当前保留中文案例介绍。
                    </div>
                  )}
                </div>
              </div>
              </div>
            </div>
          </div>
        </section>
      </div>
      <footer className="ccase-form-foot">
        <button type="button" className="ccase-cancel" onClick={onBack}>取消</button>
        <button type="button" className="ccase-preview-btn" onClick={() => setPreview(true)}>预览</button>
        <button type="button" className="ccase-save" onClick={save}>保存</button>
      </footer>
      {preview && (
        <div className="ccase-mask" onClick={() => setPreview(false)}>
          <div className="ccase-dialog" onClick={(event) => event.stopPropagation()}>
            <h3>{form.name || "未命名案例"}</h3>
            <div dangerouslySetInnerHTML={{ __html: previewHtml || "<p>暂无正文</p>" }} />
            <div className="ccase-dialog-foot">
              <button type="button" className="ccase-cancel" onClick={() => setPreview(false)}>关闭</button>
            </div>
          </div>
        </div>
      )}
      <CaseAiDialog
        open={aiOpen}
        mode="optimize"
        phaseMode={phaseMode}
        engine={aiEngine}
        entrySource="detail"
        source={{
          id: form.id || caseId,
          status: form.status,
          name: form.name,
          summary: form.summary,
          body: editorRef.current?.innerHTML || form.body,
          categories: form.categories,
          cover: form.cover,
          seoTitle: form.seoTitle,
          keywords: form.keywords,
          seoDesc: form.seoDesc,
          tags: form.tags || [],
        }}
        onClose={() => setAiOpen(false)}
        onStashed={isV2 ? (msg) => setToast(msg || "已暂存至「AI 案例任务箱」") : undefined}
        onCommit={(draft, status) => {
          const next = {
            ...form,
            id: savedId.current,
            name: draft.title,
            summary: draft.summary,
            body: draft.body,
            categories: draft.categories?.length ? draft.categories : form.categories,
            seoTitle: draft.seoTitle || draft.title,
            keywords: draft.keywords || "",
            seoDesc: draft.seoDesc || draft.summary,
            tags: draft.tags || form.tags || [],
            aiTag: "",
          };
          if (editorRef.current) editorRef.current.innerHTML = draft.body;
          setAiUpdatedMeta(true);
          if (status === "applied") {
            setForm(next);
            setToast("优化内容已回填（同步更新 SEO 与标签），核对后请点保存");
            return next;
          }
          const saved = saveCase({
            ...next,
            status,
            visible: status === "published",
            publishedAt: status === "published" ? (form.publishedAt || formatNow()) : form.publishedAt,
          });
          if (!saved) {
            setToast("保存失败");
            return null;
          }
          savedId.current = saved.id;
          setForm({ ...saved, categories: [...(saved.categories || [])] });
          setToast(status === "published" ? "优化结果已直接发布上线" : "优化结果已保存为草稿");
          return saved;
        }}
      />
      {toast ? <div className="ccase-toast" role="status">{toast}</div> : null}
    </div>
  );
}
