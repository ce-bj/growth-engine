import { useEffect, useState } from "react";
import { Icon } from "./Icons";
import ProductAiWorkbenchModal from "./ProductAiWorkbenchModal";
import { detailRichTextLength, publishProductRecord, startProductAssistOptimize, trackPdpEvent } from "../productStore";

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

  const title = product?.title ?? "";
  const sku = product?.sku ?? "";
  const model = product?.model ?? "";
  const weight = product?.weight ?? "";
  const volume = product?.volume ?? "";
  const delivery = product?.delivery ?? "";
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

  function handleApplyFromModal({ title: nextTitle, summary: nextSummary, contentHtml: nextHtml, traceId, source, strategy, wasModified }) {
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
      title: nextTitle || title,
      summary: nextSummary,
      contentHtml: nextHtml,
    });
    setAiModalOpen(false);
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
    setDirty(false);
    startProductAssistOptimize(product);
    onBack?.();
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
            来自 AI Ready · 产品详情页信息不足（行业锁定：{aiReadyContext.industry}）
          </span>
        )}
        {dirty && (
          <span className="edit-unsaved-pill">有未发布更改（无草稿态，请核对后点击「发布」）</span>
        )}
      </header>

      {/* 回填后待发布引导横幅 */}
      {appliedMeta && dirty && (
        <div className="edit-ai-applied-bar">
          <div>
            <strong>AI 优化内容已回填至「摘要描述」与「产品描述」</strong>
            <span>（尚未对外发布，请核对无误后点击底部「发布」按钮正式上线）</span>
          </div>
          <div className="edit-ai-applied-actions">
            <button type="button" className="btn" onClick={handleUndoAiApply}>
              撤销本次 AI 回填
            </button>
            <button type="button" className="btn" onClick={openAiModalFromButton}>
              再次优化
            </button>
            <button type="button" className="btn btn-primary" onClick={handlePublish}>
              立即发布上线
            </button>
          </div>
        </div>
      )}

      {/* 发布成功横幅（AI Ready 来源给出返回继续处理下一个的快捷引导） */}
      {publishedBanner && (
        <div className="edit-published-bar">
          <div>
            <strong>「{publishedBanner.productName}」已发布上线</strong>
            <span>
              （发布时间 {publishedBanner.publishTime}
              {publishedBanner.fromAiReady
                ? " · AI Ready 中该产品状态已同步更新为「已通过 · AI优化」，本期不复检"
                : ""}
              ）
            </span>
          </div>
          <div className="edit-ai-applied-actions">
            {publishedBanner.fromAiReady && onReturnAiReady && (
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => onReturnAiReady(product?.bizId)}
              >
                返回 AI Ready 继续优化下一个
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
              <p className="upload-hint">可将本地文件拖拽到此处上传</p>
              <div className="upload-box image">
                <Icon name="plus" size={28} />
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
                  <div className="attach-zone">
                    <div className="hint">可将本地文件拖拽到此处上传</div>
                    <button className="btn btn-primary" type="button">
                      添加文件
                    </button>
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
                        <svg className="spark" width="14" height="14" viewBox="0 0 16 16" aria-hidden>
                          <path fill="currentColor" d="M8 0.8 9.15 5.2h4.55L10.1 7.9l1.2 4.5L8 10.4 4.7 12.4l1.2-4.5L2.3 5.2h4.55z" />
                        </svg>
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
                            当前产品详情正文为空。点击右上角「<strong>AI优化详情</strong>」补充资料后生成。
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
                <div className="section-head bar" style={{ marginBottom: 16, cursor: "default" }}>
                  参数
                </div>
                <div className="form-item">
                  <label className="form-label">参数1</label>
                  <input className="input" />
                </div>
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
                    style={{ maxWidth: 360 }}
                  />
                  <p className="note-text">
                    若产品有多个规格，最低起订量针对每个规格分别生效；下单时各规格购买数量均需满足最低起订量。
                  </p>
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
                    <tr>
                      <td>
                        <div className="ops">
                          <button className="link-btn" type="button">
                            删除
                          </button>
                          <button className="link-btn" type="button">
                            添加
                          </button>
                        </div>
                      </td>
                      <td>
                        <input className="input" defaultValue="1" style={{ width: 80 }} />
                      </td>
                      <td>
                        <input className="input" defaultValue="2" style={{ width: 80 }} />
                      </td>
                      <td>
                        <input className="input" defaultValue="1" style={{ width: 80 }} />
                      </td>
                      <td>
                        <div className="tier-preview">
                          购买数量 1-2 个：批发价 ¥1 / 个 如果 &gt; 2个，价格按 ¥1 / 个。
                        </div>
                      </td>
                    </tr>
                  </tbody>
                </table>
                <p className="note-text">
                  若实际购买数量大于设置的最大阶梯数量，则按最后一个阶梯的价格计算。
                </p>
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
      />

      {thinOpen && (
        <div className="pdp-submask" onClick={() => setThinOpen(false)}>
          <div className="pdp-subdialog is-wide" role="dialog" aria-modal="true" onClick={(event) => event.stopPropagation()}>
            <h3>字数过少</h3>
            <p>
              当前详情正文共 {detailRichTextLength(contentHtml)} 字。搜索引擎和AI能读到的内容有限，介绍和引用时不容易用到这个页面，建议优化后再发布。
            </p>
            <div className="pdp-subdialog-actions">
              <button type="button" className="pdp-btn" onClick={() => setThinOpen(false)}>
                取消
              </button>
              <button type="button" className="pdp-btn" onClick={forcePublishShort}>
                不优化，直接发布
              </button>
              <span className="pdp-tip">
                <button type="button" className="pdp-btn is-primary" onClick={optimizeFromPublish} aria-describedby="pdp-optimize-tip">
                  去 AI 一键优化
                </button>
                <span className="pdp-tip-bubble" id="pdp-optimize-tip" role="tooltip">
                  AI 会结合产品名称、行业规范和现有正文重写详情，补全产品是什么、用在哪里等关键信息，让搜索引擎和 AI 介绍、引用这个产品详情页时有内容可用。
                </span>
              </span>
            </div>
          </div>
        </div>
      )}

      {/* 无草稿态未发布离开防呆弹窗 */}
      {leaveConfirmOpen && (
        <div className="pdp-submask" onClick={() => setLeaveConfirmOpen(false)}>
          <div className="pdp-subdialog" onClick={(e) => e.stopPropagation()}>
            <h3>当前修改尚未发布，确认离开吗？</h3>
            <p>
              产品详情后台当前无草稿箱状态。离开编辑页后，刚刚回填或修改的摘要与正文将全部清空（且不会同步更新 AI Ready 状态）。
            </p>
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
                放弃修改并离开
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
