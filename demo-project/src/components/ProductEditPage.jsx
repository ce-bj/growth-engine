import { useEffect, useRef, useState } from "react";
import { AiSpark, Icon } from "./Icons";
import ProductAiWorkbenchModal from "./ProductAiWorkbenchModal";
import { detailRichTextLength, publishProductRecord, trackPdpEvent } from "../productStore";

const TOOLBAR = [
  "↶",
  "↷",
  "|",
  "🔍",
  "🖌",
  "⌫",
  "|",
  "H",
  "A▼",
  "▮",
  "|",
  "B",
  "I",
  "U",
  "S",
  "x²",
  "x₂",
  "|",
  "左",
  "中",
  "右",
  "两端",
  "|",
  "•",
  "1.",
  "|",
  "🖼",
  "▶",
  "📎",
  "表",
  "🔗",
  "<>",
];

export default function ProductEditPage({
  product,
  onProductChange,
  onBack,
  aiReadyContext = null,
  autoOpenAiStamp = 0,
  onPublished,
  onReturnAiReady,
  aiOptimizeButtonState = { disabled: false, label: "AI优化详情" },
}) {
  const [extendedOpen, setExtendedOpen] = useState(true);
  const [paramOpen, setParamOpen] = useState(true);
  const [specOpen, setSpecOpen] = useState(true);
  const [salesOpen, setSalesOpen] = useState(true);
  const [editorTab, setEditorTab] = useState("info");
  const [specEnabled, setSpecEnabled] = useState(false);
  const [fullWidth, setFullWidth] = useState(false);

  // 独立弹窗工作台与回填/发布状态
  const [aiModalOpen, setAiModalOpen] = useState(false);
  const [modalSource, setModalSource] = useState("product_edit_button");
  const [appliedMeta, setAppliedMeta] = useState(null);
  const [dirty, setDirty] = useState(false);
  const [publishedBanner, setPublishedBanner] = useState(null);
  const [leaveConfirmOpen, setLeaveConfirmOpen] = useState(false);
  const [thinOpen, setThinOpen] = useState(false);
  const [stashNotice, setStashNotice] = useState("");
  const attachFileRef = useRef(null);

  const title = product?.title ?? "";
  const sku = product?.sku ?? "";
  const model = product?.model ?? "";
  const weight = product?.weight ?? "";
  const volume = product?.volume ?? "";
  const delivery = product?.delivery ?? "";
  const mainImages = Array.isArray(product?.mainImages) ? product.mainImages : [];
  const attachments = Array.isArray(product?.attachments) ? product.attachments : [];
  const customParams = Array.isArray(product?.customParams) ? product.customParams : [];
  const moq = product?.moq ?? "";
  const priceTiers = Array.isArray(product?.priceTiers) && product.priceTiers.length
    ? product.priceTiers
    : [{ min: "", max: "", price: "" }];
  const summary = product?.summary ?? "";
  const contentHtml = product?.contentHtml ?? "";
  const categoryName = product?.categoryName ?? "";
  const publishTime = product?.publishTime || "2026-11-26 14:38:53";

  // 从 AI Ready 跳转过来时，自动弹出独立工作台弹窗
  useEffect(() => {
    if (autoOpenAiStamp && aiReadyContext) {
      setModalSource("ai_ready_optimize");
      setAiModalOpen(true);
      setPublishedBanner(null);
    }
  }, [autoOpenAiStamp, aiReadyContext]);

  // 切换产品时重置未保存态
  useEffect(() => {
    setDirty(false);
    setAppliedMeta(null);
    setPublishedBanner(null);
  }, [product?.bizId]);

  useEffect(() => {
    if (!stashNotice) return undefined;
    const t = window.setTimeout(() => setStashNotice(""), 2400);
    return () => window.clearTimeout(t);
  }, [stashNotice]);

  function openAiModalFromButton() {
    if (aiOptimizeButtonState.disabled) return;
    setModalSource(aiReadyContext ? "ai_ready_optimize" : "product_edit_button");
    setAiModalOpen(true);
  }

  function update(key, value) {
    setDirty(true);
    setPublishedBanner(null);
    onProductChange({ ...product, [key]: value });
  }

  function handleApplyFromModal({ summary: nextSummary, contentHtml: nextHtml, traceId, source, strategy, wasModified }) {
    setAppliedMeta({
      traceId,
      source,
      strategy,
      wasModified,
      prevTitle: title,
      prevSummary: summary,
      prevHtml: contentHtml,
    });
    setDirty(true);
    setPublishedBanner(null);
    onProductChange({
      ...product,
      summary: nextSummary,
      contentHtml: nextHtml,
    });
    setAiModalOpen(false);
  }

  function handleDirectPublishFromModal({ summary: nextSummary, contentHtml: nextHtml, traceId, source, strategy, wasModified }) {
    const nextProduct = {
      ...product,
      summary: nextSummary,
      contentHtml: nextHtml,
    };
    const saved = publishProductRecord(nextProduct, {
      aiOptimized: true,
      contentThin: false,
    });
    const fromAiReady = Boolean(aiReadyContext || source === "ai_ready_optimize");

    trackPdpEvent("pdp_ai_user_publish", {
      optimize_trace_id: traceId,
      source,
      mode: "optimize",
      product_id: saved.id,
      strategy,
      adopt_type: wasModified ? "edited_adopt" : "full_adopt",
      ai_ready_synced: fromAiReady,
    });

    onProductChange({
      ...nextProduct,
      bizId: saved.id,
      publishTime: saved.publishTime,
      aiOptimized: saved.aiOptimized,
    });
    setAppliedMeta(null);
    setDirty(false);
    setAiModalOpen(false);
    setPublishedBanner({
      fromAiReady,
      productName: saved.name,
      publishTime: saved.publishTime,
    });
    onPublished?.({
      productId: saved.id,
      productName: saved.name,
      fromAiReady,
      aiReadyContext,
    });
  }

  function handleAddAttachmentFile(file) {
    if (!file) return;
    const sizeText = file.size >= 1024 * 1024
      ? `${(file.size / (1024 * 1024)).toFixed(1)} MB`
      : `${Math.max(1, Math.round(file.size / 1024))} KB`;
    update("attachments", [
      ...attachments,
      { id: `att-${Date.now()}`, name: file.name, size: sizeText },
    ]);
  }

  function updateCustomParam(index, field, val) {
    const next = customParams.map((item, i) => (i === index ? { ...item, [field]: val } : item));
    update("customParams", next);
  }

  function addCustomParam() {
    update("customParams", [...customParams, { key: "", value: "" }]);
  }

  function removeCustomParam(index) {
    update("customParams", customParams.filter((_, i) => i !== index));
  }

  function updatePriceTier(index, field, val) {
    const next = priceTiers.map((item, i) => (i === index ? { ...item, [field]: val } : item));
    update("priceTiers", next);
  }

  function addPriceTier() {
    update("priceTiers", [...priceTiers, { min: "", max: "", price: "" }]);
  }

  function removePriceTier(index) {
    const next = priceTiers.filter((_, i) => i !== index);
    update("priceTiers", next.length ? next : [{ min: "", max: "", price: "" }]);
  }

  function handleUndoAiApply() {
    if (!appliedMeta) return;
    onProductChange({
      ...product,
      title: appliedMeta.prevTitle ?? title,
      summary: appliedMeta.prevSummary,
      contentHtml: appliedMeta.prevHtml,
    });
    setAppliedMeta(null);
    setDirty(false);
  }

  function publishNow({ contentThin }) {
    const saved = publishProductRecord(product, {
      aiOptimized: Boolean(appliedMeta || product?.aiOptimized),
      contentThin,
    });
    const fromAiReady = Boolean(aiReadyContext || appliedMeta?.source === "ai_ready_optimize");

    if (appliedMeta) {
      trackPdpEvent("pdp_ai_user_publish", {
        optimize_trace_id: appliedMeta.traceId,
        source: appliedMeta.source,
        product_id: saved.id,
        strategy: appliedMeta.strategy,
        adopt_type: appliedMeta.wasModified ? "edited_adopt" : "full_adopt",
        ai_ready_synced: fromAiReady,
      });
    }

    onProductChange({
      ...product,
      bizId: saved.id,
      publishTime: saved.publishTime,
      aiOptimized: saved.aiOptimized,
    });
    setDirty(false);
    setPublishedBanner({
      fromAiReady,
      productName: saved.name,
      publishTime: saved.publishTime,
    });
    onPublished?.({
      productId: saved.id,
      productName: saved.name,
      fromAiReady,
      aiReadyContext,
    });
  }

  function handlePublish() {
    if (detailRichTextLength(product?.contentHtml) <= 300) {
      setThinOpen(true);
      return;
    }
    publishNow({ contentThin: false });
  }

  function forcePublishShort() {
    setThinOpen(false);
    publishNow({ contentThin: true });
  }

  function optimizeFromPublish() {
    setThinOpen(false);
    setModalSource("product_publish_thin_intercept");
    setAiModalOpen(true);
  }

  function handleAttemptBack() {
    if (dirty) {
      setLeaveConfirmOpen(true);
      return;
    }
    onBack?.();
  }

  return (
    <>
      <header className="page-header">
        <button className="back" type="button" onClick={handleAttemptBack}>
          <Icon name="back" size={14} />
          <span className="back-text">返回</span>
        </button>
        <h1>{product?.bizId ? "编辑产品" : "新增产品"}</h1>
        {aiReadyContext && (
          <span className="edit-aiready-pill">
            AI Ready · {aiReadyContext.industry}
          </span>
        )}
        {dirty && <span className="edit-unsaved-pill">未发布</span>}
      </header>

      {/* 回填后待发布横幅 */}
      {appliedMeta && dirty && (
        <div className="edit-ai-applied-bar">
          <div>
            <strong>已填入摘要与产品详情</strong>
            <span>尚未发布</span>
          </div>
          <div className="edit-ai-applied-actions">
            <button type="button" className="btn" onClick={handleUndoAiApply}>
              撤销
            </button>
            <button type="button" className="btn" onClick={openAiModalFromButton}>
              再次优化
            </button>
            <button type="button" className="btn btn-primary" onClick={handlePublish}>
              立即发布
            </button>
          </div>
        </div>
      )}

      {/* 发布成功横幅 */}
      {publishedBanner && (
        <div className="edit-published-bar">
          <div>
            <strong>已发布</strong>
            <span>
              {publishedBanner.publishTime}
              {publishedBanner.fromAiReady ? " · AI Ready 已同步" : ""}
            </span>
          </div>
          <div className="edit-ai-applied-actions">
            {publishedBanner.fromAiReady && onReturnAiReady && (
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => onReturnAiReady(product?.bizId)}
              >
                返回 AI Ready 继续优化
              </button>
            )}
            <button type="button" className="btn" onClick={() => onBack?.()}>
              返回产品列表
            </button>
          </div>
        </div>
      )}

      <div className={`page-body${fullWidth ? " is-fullwidth" : ""}`}>
        <nav className="icon-rail" aria-label="侧栏导航">
          {[
            ["setting", "设置", true],
            ["seo", "SEO", false],
            ["tag", "标签", false],
            ["related", "相关", false],
          ].map(([icon, label, active]) => (
            <button
              key={label}
              className={`icon-rail-btn${active ? " active" : ""}`}
              type="button"
            >
              <span className="glyph">
                <Icon name={icon} size={18} />
              </span>
              <span>{label}</span>
            </button>
          ))}
        </nav>

        <aside className="settings-panel">
          <div className="settings-row">
            <span className="settings-label">显示状态</span>
            <button className="switch on" type="button" aria-label="显示状态" />
          </div>

          <div className="settings-block">
            <span className="settings-label">发布时间</span>
            <div className="input-with-prefix">
              <Icon name="calendar" size={14} color="rgba(0,0,0,0.45)" />
              <input defaultValue={publishTime} readOnly key={publishTime} />
            </div>
          </div>

          <div className="settings-block">
            <span className="settings-label">浏览量</span>
            <div className="input-with-addon">
              <input className="input" placeholder="请输入浏览量" />
              <button className="addon-btn" type="button">
                随机
              </button>
            </div>
          </div>

          <div className="settings-block">
            <span className="settings-label">产品展示页面</span>
            <div className="field-stack">
              <div>
                <div className="sub-label">PC站</div>
                <select className="select" defaultValue="">
                  <option value="" disabled>
                    请选择PC站展示页面
                  </option>
                </select>
              </div>
              <div>
                <div className="sub-label">H5站</div>
                <select className="select" defaultValue="">
                  <option value="" disabled>
                    请选择H5站展示页面
                  </option>
                </select>
              </div>
            </div>
          </div>

          <div className="settings-block">
            <span className="settings-label">会员权限</span>
            <p className="settings-hint">以下访客可以查看此内容</p>
            <div className="radio-group">
              <label className="radio">
                <input type="radio" name="member" defaultChecked />
                全部访客
              </label>
              <label className="radio">
                <input type="radio" name="member" />
                指定访客
              </label>
            </div>
          </div>
        </aside>

        <main className="editor-pane">
          {/* 顶部元信息 */}
          <section className="card">
            <div className="meta-row">
              <div className="form-item" style={{ marginBottom: 0 }}>
                <label className="form-label">产品类型</label>
                <select className="select" defaultValue="normal">
                  <option value="normal">普通商品</option>
                </select>
              </div>
              <div className="form-item" style={{ marginBottom: 0 }}>
                <label className="form-label required">产品分类</label>
                <div className="category-field">
                  <div className="tag-box">
                    {categoryName ? (
                      <span className="tag blue">
                        {categoryName}
                        <button className="x" type="button" onClick={() => update("categoryName", "")}>
                          ×
                        </button>
                      </span>
                    ) : (
                      <span style={{ color: "rgba(0,0,0,0.25)" }}>请选择分类</span>
                    )}
                  </div>
                  <button className="link-btn" type="button">
                    新增分类
                  </button>
                </div>
              </div>
              <div className="form-item" style={{ marginBottom: 0 }}>
                <label className="form-label">所属模板</label>
                <select className="select" defaultValue="default">
                  <option value="default">默认属性类型</option>
                </select>
              </div>
            </div>
          </section>

          {/* 基本信息 */}
          <section className="card">
            <h2 className="section-head">基本信息</h2>

            <div className="form-item">
              <label className="form-label required">产品名称</label>
              <input
                className="input"
                placeholder="请输入产品名称"
                value={title}
                onChange={(e) => update("title", e.target.value)}
              />
            </div>

            <div className="form-item">
              <label className="form-label">产品图片</label>
              <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
                {mainImages.map((img) => (
                  <div
                    key={img.id}
                    style={{
                      width: 88,
                      height: 88,
                      border: "1px solid #e2e8f0",
                      borderRadius: 4,
                      overflow: "hidden",
                      background: "#f8fafc",
                    }}
                    title={img.caption || img.name}
                  >
                    <img
                      src={img.url}
                      alt={img.caption || img.name}
                      style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }}
                    />
                  </div>
                ))}
                <div className="upload-box image">
                  <Icon name="plus" size={28} />
                </div>
              </div>
            </div>

            <div className="form-item">
              <label className="form-label">产品视频</label>
              <div className="upload-box video">
                <Icon name="video" size={40} />
              </div>
            </div>

            <div className="form-item">
              <label className="form-label">编号</label>
              <input
                className="input"
                placeholder="请输入编号"
                value={sku}
                onChange={(e) => update("sku", e.target.value)}
                style={{ maxWidth: 480 }}
              />
            </div>
          </section>

          {/* 扩展信息 */}
          <section className="card">
            <button
              className="section-head bar"
              type="button"
              onClick={() => setExtendedOpen((v) => !v)}
              style={{ width: "100%", border: "none", textAlign: "left" }}
            >
              扩展信息
              <span className="chevron">
                <Icon name={extendedOpen ? "up" : "down"} size={14} />
              </span>
            </button>

            {extendedOpen ? (
              <div style={{ paddingTop: 20 }}>
                <div className="form-item">
                  <label className="form-label">产品型号</label>
                  <input
                    className="input"
                    value={model}
                    onChange={(e) => update("model", e.target.value)}
                  />
                </div>

                <div className="form-item">
                  <label className="form-label">重量</label>
                  <div className="input-affix" style={{ maxWidth: 480 }}>
                    <input
                      className="input"
                      value={weight}
                      onChange={(e) => update("weight", e.target.value)}
                    />
                    <span className="affix">
                      kg <Icon name="down" size={12} />
                    </span>
                  </div>
                </div>

                <div className="form-item">
                  <label className="form-label">体积</label>
                  <div className="input-affix" style={{ maxWidth: 480 }}>
                    <input
                      className="input"
                      value={volume}
                      onChange={(e) => update("volume", e.target.value)}
                    />
                    <span className="affix">
                      m³ <Icon name="down" size={12} />
                    </span>
                  </div>
                </div>

                <div className="form-item">
                  <label className="form-label">交货期</label>
                  <input
                    className="input"
                    value={delivery}
                    onChange={(e) => update("delivery", e.target.value)}
                    style={{ maxWidth: 480 }}
                  />
                </div>

                <div className="form-item">
                  <label className="form-label">产品附件</label>
                  <div className="attach-zone" style={{ flexDirection: "column", alignItems: "flex-start", gap: 8 }}>
                    {attachments.length > 0 && (
                      <div style={{ display: "flex", flexWrap: "wrap", gap: 6, width: "100%" }}>
                        {attachments.map((att) => (
                          <span
                            key={att.id}
                            className="tag blue"
                            style={{ display: "inline-flex", alignItems: "center", gap: 6 }}
                          >
                            {att.name}
                            {att.size ? ` (${att.size})` : ""}
                            <button
                              className="x"
                              type="button"
                              onClick={() =>
                                update(
                                  "attachments",
                                  attachments.filter((item) => item.id !== att.id),
                                )
                              }
                            >
                              ×
                            </button>
                          </span>
                        ))}
                      </div>
                    )}
                    <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                      <button
                        className="btn btn-primary"
                        type="button"
                        onClick={() => attachFileRef.current?.click()}
                      >
                        添加文件
                      </button>
                      <input
                        ref={attachFileRef}
                        type="file"
                        accept=".pdf,.doc,.docx,.dwg,.step,.stp,.xls,.xlsx"
                        hidden
                        onChange={(e) => {
                          handleAddAttachmentFile(e.target.files?.[0]);
                          e.target.value = "";
                        }}
                      />
                    </div>
                  </div>
                </div>

                <div className="form-item">
                  <div className="btn-link-row">
                    <div className="editor-tools-left">
                      <span className="desc-label">产品描述</span>
                      <button className="link-btn" type="button">
                        <Icon name="old-editor" size={14} /> 返回旧版编辑器
                      </button>
                    </div>
                    <div className="editor-tools-right">
                      <button
                        className={`ai-optimize-btn is-prominent${aiOptimizeButtonState.disabled ? " is-busy" : ""}`}
                        type="button"
                        onClick={openAiModalFromButton}
                        disabled={aiOptimizeButtonState.disabled}
                        title="打开 AI优化详情"
                      >
                        <AiSpark />
                        {aiOptimizeButtonState.label}
                      </button>
                      <button type="button" onClick={() => setFullWidth((value) => !value)}>
                        <Icon name="expand" size={14} /> {fullWidth ? "退出全宽模式" : "切换全宽模式"}
                      </button>
                      <button type="button">
                        <Icon name="phone" size={14} /> 手机预览
                      </button>
                    </div>
                  </div>

                  <div className="editor-tabs">
                    <button
                      className={`editor-tab${editorTab === "info" ? " active" : ""}`}
                      type="button"
                      onClick={() => setEditorTab("info")}
                    >
                      详情
                    </button>
                    <button
                      className={`editor-tab${editorTab === "detail" ? " active" : ""}`}
                      type="button"
                      onClick={() => setEditorTab("detail")}
                    >
                      产品详情
                    </button>
                  </div>

                  <div className="rich-editor">
                    <div className="rich-toolbar">
                      {TOOLBAR.map((item, idx) =>
                        item === "|" ? (
                          <span className="tool-sep" key={`sep-${idx}`} />
                        ) : (
                          <button className="tool-btn" type="button" key={`${item}-${idx}`}>
                            {item}
                          </button>
                        ),
                      )}
                    </div>
                    <div className="rich-body">
                      {contentHtml ? (
                        <div
                          className="rich-html-output"
                          dangerouslySetInnerHTML={{ __html: contentHtml }}
                        />
                      ) : (
                        <div className="rich-empty-guide">
                          <p>
                            暂无产品详情，可点击右上角「<strong>AI优化详情</strong>」生成。
                          </p>
                        </div>
                      )}
                    </div>
                  </div>
                </div>

                <div className="form-item">
                  <button className="btn btn-primary" type="button">
                    产品详情设计器
                  </button>
                </div>

                <div className="form-item">
                  <label className="form-label">摘要描述</label>
                  <textarea
                    className="summary-textarea"
                    rows={3}
                    placeholder="用于搜索摘要，优化后回填到这里"
                    value={summary}
                    onChange={(e) => update("summary", e.target.value)}
                  />
                  <button className="link-btn" type="button" style={{ marginTop: 8 }}>
                    从富文本获取
                  </button>
                </div>

                <div className="form-item">
                  <label className="form-label">360°全景展示</label>
                  <div className="upload-zone gray">
                    <div>可将本地文件拖拽到此处上传</div>
                    <div className="plus-box">
                      <Icon name="plus" size={24} />
                    </div>
                    <div className="sub">上传图片大小保持一致</div>
                  </div>
                </div>

                <div className="form-item">
                  <label className="form-label">所属橱窗</label>
                  <select className="select" defaultValue="">
                    <option value="" disabled>
                      请选择
                    </option>
                  </select>
                </div>
                <div className="form-item">
                  <label className="form-label">所属标记</label>
                  <select className="select" defaultValue="">
                    <option value="" disabled>
                      请选择
                    </option>
                  </select>
                </div>
                <div className="form-item">
                  <label className="form-label">所属品牌</label>
                  <select className="select" defaultValue="">
                    <option value="" disabled>
                      请选择
                    </option>
                  </select>
                </div>

                <div className="form-item">
                  <label className="form-label">扩展按钮</label>
                  <div className="ext-btn-row">
                    <input
                      className="input"
                      placeholder="请输入完整链接 例: http://www.300.cn"
                    />
                    <span className="ext-label">扩展按钮</span>
                  </div>
                </div>
              </div>
            ) : null}
          </section>

          {/* 产品参数 */}
          <section className="card collapse-card">
            <button
              className="section-head bar"
              type="button"
              onClick={() => setParamOpen((v) => !v)}
              style={{ width: "100%", border: "none", textAlign: "left" }}
            >
              产品参数
              <span className="chevron">
                <Icon name={paramOpen ? "up" : "down"} size={14} />
              </span>
            </button>
            {paramOpen ? (
              <div className="collapse-body">
                {customParams.map((item, idx) => (
                  <div
                    key={`param-${idx}`}
                    className="form-item"
                    style={{ display: "flex", alignItems: "center", gap: 8, maxWidth: 640 }}
                  >
                    <input
                      className="input"
                      style={{ width: 180 }}
                      placeholder="参数名"
                      value={item.key}
                      onChange={(e) => updateCustomParam(idx, "key", e.target.value)}
                    />
                    <input
                      className="input"
                      style={{ flex: 1 }}
                      placeholder="参数值"
                      value={item.value}
                      onChange={(e) => updateCustomParam(idx, "value", e.target.value)}
                    />
                    <button className="link-btn" type="button" onClick={() => removeCustomParam(idx)}>
                      删除
                    </button>
                  </div>
                ))}
                <button className="link-btn" type="button" onClick={addCustomParam}>
                  + 添加参数
                </button>
              </div>
            ) : null}
          </section>

          {/* 产品规格 */}
          <section className="card collapse-card">
            <button
              className="section-head bar"
              type="button"
              onClick={() => setSpecOpen((v) => !v)}
              style={{ width: "100%", border: "none", textAlign: "left" }}
            >
              产品规格
              <span className="chevron">
                <Icon name={specOpen ? "up" : "down"} size={14} />
              </span>
            </button>
            {specOpen ? (
              <div className="collapse-body">
                <div className="form-item" style={{ marginBottom: 0 }}>
                  <label className="form-label">规格设置</label>
                  <div style={{ display: "flex", alignItems: "center" }}>
                    <button
                      className={`switch${specEnabled ? " on" : ""}`}
                      type="button"
                      onClick={() => setSpecEnabled((v) => !v)}
                    />
                    <span className="help-inline">
                      若未开启规格，则无法选择“根据规格设置阶梯价格”的定价方式，仅支持“根据数量设置阶梯价格”
                    </span>
                  </div>
                </div>
              </div>
            ) : null}
          </section>

          {/* 销售方式 */}
          <section className="card collapse-card">
            <button
              className="section-head bar"
              type="button"
              onClick={() => setSalesOpen((v) => !v)}
              style={{ width: "100%", border: "none", textAlign: "left" }}
            >
              销售方式
              <span className="chevron">
                <Icon name={salesOpen ? "up" : "down"} size={14} />
              </span>
            </button>
            {salesOpen ? (
              <div className="collapse-body">
                <div className="form-item">
                  <label className="form-label">定价方式</label>
                  <label className="radio">
                    <input type="radio" name="price" defaultChecked />
                    根据数量设置阶梯价格
                    <Icon name="info" size={14} color="rgba(0,0,0,0.45)" />
                  </label>
                </div>

                <div className="form-item">
                  <label className="form-label">库存</label>
                  <input className="input" placeholder="请输入库存" style={{ maxWidth: 360 }} />
                </div>

                <div className="form-item">
                  <label className="form-label">最低起订量</label>
                  <input
                    className="input"
                    placeholder="请输入最低起订量"
                    value={moq}
                    onChange={(e) => update("moq", e.target.value)}
                    style={{ maxWidth: 360 }}
                  />
                </div>

                <table className="tier-table">
                  <thead>
                    <tr>
                      <th>操作</th>
                      <th>阶梯最小购买数量</th>
                      <th>
                        阶梯最大购买数量 <Icon name="info" size={12} color="rgba(0,0,0,0.45)" />
                      </th>
                      <th>批发价(¥)</th>
                      <th>预览</th>
                    </tr>
                  </thead>
                  <tbody>
                    {priceTiers.map((tier, idx) => (
                      <tr key={`tier-${idx}`}>
                        <td>
                          <div className="ops">
                            <button className="link-btn" type="button" onClick={() => removePriceTier(idx)}>
                              删除
                            </button>
                            <button className="link-btn" type="button" onClick={addPriceTier}>
                              添加
                            </button>
                          </div>
                        </td>
                        <td>
                          <input
                            className="input"
                            value={tier.min}
                            onChange={(e) => updatePriceTier(idx, "min", e.target.value)}
                            style={{ width: 80 }}
                          />
                        </td>
                        <td>
                          <input
                            className="input"
                            value={tier.max}
                            onChange={(e) => updatePriceTier(idx, "max", e.target.value)}
                            style={{ width: 80 }}
                          />
                        </td>
                        <td>
                          <input
                            className="input"
                            value={tier.price}
                            onChange={(e) => updatePriceTier(idx, "price", e.target.value)}
                            style={{ width: 80 }}
                          />
                        </td>
                        <td>
                          <div className="tier-preview">
                            {tier.min && tier.price
                              ? `购买数量 ${tier.min}${tier.max ? `–${tier.max}` : "+"}：批发价 ¥${tier.price}`
                              : "—"}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : null}
          </section>
        </main>
      </div>

      <footer className="page-footer">
        <button className="btn" type="button" onClick={handleAttemptBack}>
          取消
        </button>
        <button className="btn btn-primary" type="button" onClick={handlePublish}>
          发布
        </button>
        <button className="btn btn-ghost-primary" type="button">
          预览
        </button>
      </footer>

      {/* 独立 AI 产品详情工作台弹窗 */}
      <ProductAiWorkbenchModal
        open={aiModalOpen}
        product={product}
        source={modalSource}
        aiReadyContext={aiReadyContext}
        onClose={() => setAiModalOpen(false)}
        onApply={handleApplyFromModal}
        onDirectPublish={handleDirectPublishFromModal}
        onStashed={() => setStashNotice("已暂存至产品列表「AI 草稿箱」")}
      />

      {stashNotice ? <div className="pl-toast" role="status">{stashNotice}</div> : null}

      {thinOpen && (
        <div className="pdp-submask" onClick={() => setThinOpen(false)}>
          <div className="pdp-subdialog is-wide" role="dialog" aria-modal="true" onClick={(event) => event.stopPropagation()}>
            <h3>字数过少</h3>
            <p>
              当前详情正文共 {detailRichTextLength(contentHtml)} 字，建议优化后再发布。
            </p>
            <div className="pdp-subdialog-actions">
              <button type="button" className="pdp-btn" onClick={() => setThinOpen(false)}>
                取消
              </button>
              <button type="button" className="pdp-btn" onClick={forcePublishShort}>
                不优化，直接发布
              </button>
              <button type="button" className="pdp-btn is-primary" onClick={optimizeFromPublish}>
                去 AI 一键优化
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 未发布离开防呆弹窗 */}
      {leaveConfirmOpen && (
        <div className="pdp-submask" onClick={() => setLeaveConfirmOpen(false)}>
          <div className="pdp-subdialog" onClick={(e) => e.stopPropagation()}>
            <h3>尚未发布，确认离开？</h3>
            <p>离开后未发布的修改将丢失。</p>
            <div className="pdp-subdialog-actions">
              <button type="button" className="pdp-btn" onClick={() => setLeaveConfirmOpen(false)}>
                留在编辑页
              </button>
              <button
                type="button"
                className="pdp-btn is-danger-outline"
                onClick={() => {
                  setLeaveConfirmOpen(false);
                  setDirty(false);
                  onBack?.();
                }}
              >
                放弃并离开
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
