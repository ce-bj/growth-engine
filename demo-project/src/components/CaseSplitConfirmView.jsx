import { Fragment, useRef, useState } from "react";
import {
  CASE_CATEGORIES,
  CASE_PRODUCTS,
  buildAutoAnonymousClientName,
} from "../caseStudyEngine";
import "./product-batch-workbench.css";

/** 将单条案例的结构化字段拼装为规范纯文字（用于「提取事实要点」展示与编辑） */
function formatStructuredFactText(item) {
  const title = String(item.title || "").trim() || "未命名案例";
  const client = String(item.customerDisplayName || "").trim() || "未填写";
  const industry = String(item.industry || "").trim() || "未识别";
  const challenge = String(item.challenge || item.rawSlice || "")
    .replace(/\s+/g, " ")
    .trim();
  const outcomes = String(item.outcomes || "")
    .replace(/\n+/g, "；")
    .replace(/\s+/g, " ")
    .trim();

  return [
    `案例名称：${title}`,
    `客户名称：${client}`,
    `客户所属行业：${industry}`,
    `核心需求与交付内容：${challenge || "无"}`,
    `交付成果/量化指标/客户原话：${outcomes || "无"}`,
  ].join("\n");
}

/** 从规范纯文字解析回结构化字段，保持行内列与纯文字事实实时同步 */
function parseStructuredFactText(text, prevItem) {
  const raw = String(text || "");
  const grab = (labelRegex) => {
    const re = new RegExp(
      `(?:^|\\n)\\s*(?:${labelRegex})\\s*[：:]\\s*([\\s\\S]*?)(?=\\n\\s*(?:案例名称|客户名称|客户所属行业|核心需求与交付内容|交付成果\\/量化指标\\/客户原话|交付成果)\\s*[：:]|$)`,
    );
    const m = raw.match(re);
    return m ? m[1].trim() : null;
  };

  const title = grab("案例名称");
  const client = grab("客户名称");
  const industry = grab("客户所属行业");
  const challenge = grab("核心需求与交付内容");
  const outcomes = grab("交付成果\\/量化指标\\/客户原话|交付成果");

  const cleanVal = (v) => (v === null ? null : v === "无" ? "" : v);
  const nextTitle = cleanVal(title);
  const nextClient = cleanVal(client);
  const nextIndustry = cleanVal(industry);
  const nextChallenge = cleanVal(challenge);
  const nextOutcomes = cleanVal(outcomes);

  const patch = {
    structuredTextOverride: raw,
  };
  if (nextTitle !== null && nextTitle) patch.title = nextTitle;
  if (nextClient !== null) {
    patch.customerDisplayName = nextClient;
    patch.isAutoAnonymous = false;
    if (prevItem.anonymityMode === "public") patch.publicClientName = nextClient;
    else patch.anonClientName = nextClient;
  }
  if (nextIndustry !== null) patch.industry = nextIndustry;
  if (nextChallenge !== null) {
    patch.challenge = nextChallenge;
    patch.brief = nextChallenge.replace(/\s+/g, " ").trim().slice(0, 72);
  }
  if (nextOutcomes !== null) {
    patch.outcomes = nextOutcomes;
    patch.hasMetrics = Boolean(nextOutcomes.trim());
  }
  return patch;
}

/**
 * 统一「批量选择生成 / 拆案例确认清单」表格视图（沿用上一版紧凑 B2B 表格交互）
 *
 * - 紧凑表格列：勾选 | 案例名称 | 案例分类 | 客户展示方式 | 关联本站产品 | 实拍图 | 提取事实要点
 * - 「提取事实要点」严格按 5 个规范字段纯文字展示：案例名称、客户名称（匿名自创/真实公开用原名）、客户所属行业、核心需求与交付内容、交付成果/量化指标/客户原话
 * - 支持行内关联本站产品、行内直接上传图片及顶部待归属图片池指派
 */
export default function CaseSplitConfirmView({
  items = [],
  selectedIds = [],
  onChangeItems,
  onChangeSelectedIds,
  unassignedImages = [],
  onChangeUnassignedImages,
  sourceSummary = "",
  originHint = "",
}) {
  const [expandedFactsId, setExpandedFactsId] = useState("");
  const [expandedImagesId, setExpandedImagesId] = useState("");
  const [expandedProductsId, setExpandedProductsId] = useState("");
  const [productQuery, setProductQuery] = useState("");
  const fileInputRef = useRef(null);
  const uploadTargetIdRef = useRef("");

  const allChecked = items.length > 0 && selectedIds.length === items.length;
  const publicCount = items.filter(
    (it) => selectedIds.includes(it.id) && it.anonymityMode === "public",
  ).length;

  function toggleAll(checked) {
    onChangeSelectedIds?.(checked ? items.map((it) => it.id) : []);
  }

  function toggleOne(id) {
    onChangeSelectedIds?.(
      selectedIds.includes(id) ? selectedIds.filter((x) => x !== id) : [...selectedIds, id],
    );
  }

  function updateItem(id, patch) {
    onChangeItems?.(
      items.map((it) => {
        if (it.id !== id) return it;
        const next = { ...it, ...patch };
        if (!("structuredTextOverride" in patch)) {
          delete next.structuredTextOverride;
        }
        return next;
      }),
    );
  }

  function switchAnonymityMode(item, nextMode) {
    if (item.anonymityMode === nextMode) return;
    if (nextMode === "anonymous") {
      const savedPublic =
        item.anonymityMode === "public" && item.customerDisplayName?.trim()
          ? item.customerDisplayName.trim()
          : item.publicClientName || "";
      const restoredAnon =
        item.anonClientName ||
        item.autoAnonymousName ||
        buildAutoAnonymousClientName(item.industry, item.rawSlice);
      updateItem(item.id, {
        anonymityMode: "anonymous",
        publicClientName: savedPublic,
        customerDisplayName: restoredAnon,
        anonClientName: restoredAnon,
      });
    } else {
      const savedAnon =
        item.anonymityMode !== "public" && item.customerDisplayName?.trim()
          ? item.customerDisplayName.trim()
          : item.anonClientName || "";
      updateItem(item.id, {
        anonymityMode: "public",
        anonClientName: savedAnon,
        customerDisplayName: item.publicClientName || "",
        isAutoAnonymous: false,
      });
    }
  }

  function assignImageToCase(imageId, targetCaseId) {
    if (!targetCaseId) return;
    const img = unassignedImages.find((x) => x.id === imageId);
    if (!img) return;
    const target = items.find((it) => it.id === targetCaseId);
    if (!target || (target.images || []).length >= 4) return;
    const cleanImg = {
      id: img.id,
      name: img.name,
      url: img.url,
      caption: img.caption || img.name?.replace(/\.[^.]+$/, "") || "",
    };
    onChangeItems?.(
      items.map((it) =>
        it.id === targetCaseId
          ? { ...it, images: [...(it.images || []), cleanImg].slice(0, 4) }
          : it,
      ),
    );
    onChangeUnassignedImages?.(unassignedImages.filter((x) => x.id !== imageId));
  }

  function removeUnassignedImage(imageId) {
    onChangeUnassignedImages?.(unassignedImages.filter((x) => x.id !== imageId));
  }

  function triggerUploadForCase(caseId) {
    uploadTargetIdRef.current = caseId;
    fileInputRef.current?.click();
  }

  function handleFilesSelected(fileList) {
    const targetId = uploadTargetIdRef.current;
    if (!targetId) return;
    const target = items.find((it) => it.id === targetId);
    if (!target) return;
    const remain = Math.max(0, 4 - (target.images?.length || 0));
    const files = Array.from(fileList || []).slice(0, remain);
    if (!files.length) return;

    Promise.all(
      files.map(
        (file, idx) =>
          new Promise((resolve) => {
            const reader = new FileReader();
            reader.onload = () =>
              resolve({
                id: `cimg_${Date.now()}_${idx}_${Math.random().toString(36).slice(2, 6)}`,
                name: file.name,
                url: String(reader.result || ""),
                caption: file.name.replace(/\.[^.]+$/, ""),
              });
            reader.onerror = () => resolve(null);
            reader.readAsDataURL(file);
          }),
      ),
    ).then((loaded) => {
      const valid = loaded.filter((img) => img?.url);
      if (!valid.length) return;
      onChangeItems?.(
        items.map((it) =>
          it.id === targetId
            ? { ...it, images: [...(it.images || []), ...valid].slice(0, 4) }
            : it,
        ),
      );
      setExpandedImagesId(targetId);
    });
  }

  function setCoverImage(itemId, imageId) {
    const target = items.find((it) => it.id === itemId);
    if (!target) return;
    const picked = (target.images || []).find((img) => img.id === imageId);
    if (!picked) return;
    const reordered = [picked, ...(target.images || []).filter((img) => img.id !== imageId)];
    updateItem(itemId, { images: reordered });
  }

  function updateImageCaption(itemId, imageId, caption) {
    const target = items.find((it) => it.id === itemId);
    if (!target) return;
    updateItem(itemId, {
      images: (target.images || []).map((img) =>
        img.id === imageId ? { ...img, caption } : img,
      ),
    });
  }

  function removeItemImage(itemId, imageId) {
    const target = items.find((it) => it.id === itemId);
    if (!target) return;
    updateItem(itemId, {
      images: (target.images || []).filter((img) => img.id !== imageId),
    });
  }

  function toggleCaseProduct(item, prodId) {
    const current = Array.isArray(item.productIds) ? item.productIds : [];
    if (current.includes(prodId)) {
      updateItem(item.id, { productIds: current.filter((x) => x !== prodId) });
      return;
    }
    if (current.length >= 3) return;
    updateItem(item.id, { productIds: [...current, prodId] });
  }

  return (
    <div className="pdpb-parse-wrap">
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        multiple
        hidden
        onChange={(e) => {
          handleFilesSelected(e.target.files);
          e.target.value = "";
        }}
      />

      <div className="pdpb-parse-bar">
        <div className="pdpb-parse-bar-left">
          <span>
            识别出 <strong>{items.length}</strong> 个独立项目案例，已选 <strong>{selectedIds.length}</strong> 篇
          </span>
          {originHint && <span className="pdpb-origin-hint">{originHint}</span>}
          {publicCount > 0 && (
            <span className="pdpb-badge is-conflict">
              {publicCount} 篇已设为公开客户全称，请确认已获授权
            </span>
          )}
        </div>
        <div className="pdpb-parse-bar-right">
          {sourceSummary && <span className="pdpb-source-meta">{sourceSummary}</span>}
        </div>
      </div>

      {/* 待归属图片池 */}
      {unassignedImages.length > 0 && (
        <div className="pdpb-unassigned-box">
          <div className="pdpb-unassigned-head">
            <strong>待归属实拍图 ({unassignedImages.length})</strong>
          </div>
          <div className="pdpb-unassigned-list">
            {unassignedImages.map((img) => (
              <div key={img.id} className="pdpb-unassigned-card">
                <img src={img.url} alt={img.name} className="pdpb-unassigned-thumb" />
                <div className="pdpb-unassigned-info">
                  <div className="pdpb-unassigned-name" title={img.name}>
                    {img.name}
                  </div>
                  <div className="pdpb-unassigned-reason">{img.reason}</div>
                  <div className="pdpb-unassigned-ops">
                    <select
                      className="pdpb-inline-input is-compact"
                      defaultValue=""
                      aria-label={`为 ${img.name} 选择所属案例`}
                      onChange={(e) => {
                        if (e.target.value) assignImageToCase(img.id, e.target.value);
                      }}
                    >
                      <option value="">选择所属案例…</option>
                      {items.map((it) => (
                        <option key={it.id} value={it.id} disabled={(it.images?.length || 0) >= 4}>
                          {it.title}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      className="pdp-link-btn"
                      onClick={() => removeUnassignedImage(img.id)}
                    >
                      忽略
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 统一拆案例确认表（沿用上一版紧凑表格风格） */}
      <table className="pdpb-table ccase-split-table">
        <thead>
          <tr>
            <th style={{ width: 32 }}>
              <input
                type="checkbox"
                aria-label="全选拆案例"
                checked={allChecked}
                onChange={(e) => toggleAll(e.target.checked)}
              />
            </th>
            <th style={{ width: 158 }}>案例名称</th>
            <th style={{ width: 112 }}>案例分类</th>
            <th style={{ width: 168 }}>客户展示方式</th>
            <th style={{ width: 132 }}>关联本站产品</th>
            <th style={{ width: 78 }}>实拍图</th>
            <th>提取事实要点</th>
          </tr>
        </thead>
        <tbody>
          {items.map((item) => {
            const checked = selectedIds.includes(item.id);
            const isFactsOpen = expandedFactsId === item.id;
            const isImagesOpen = expandedImagesId === item.id;
            const isProductsOpen = expandedProductsId === item.id;
            const hasExpandRow = isFactsOpen || isImagesOpen || isProductsOpen;
            const isPublic = item.anonymityMode === "public";
            const pickedProds = CASE_PRODUCTS.filter((p) => (item.productIds || []).includes(p.id));
            const structuredText =
              typeof item.structuredTextOverride === "string"
                ? item.structuredTextOverride
                : formatStructuredFactText(item);
            const factRows = [
              ["案例名称", item.title || "未命名案例"],
              ["客户名称", item.customerDisplayName || "未填写"],
              ["客户所属行业", item.industry || "未识别"],
              ["核心需求与交付内容", (item.challenge || item.rawSlice || "无").replace(/\s+/g, " ").trim()],
              [
                "交付成果/量化指标/客户原话",
                (item.outcomes || "").replace(/\n+/g, "；").replace(/\s+/g, " ").trim() || "无",
              ],
            ];

            return (
              <Fragment key={item.id}>
                <tr className={checked ? "" : "is-unchecked"}>
                  <td>
                    <input
                      type="checkbox"
                      checked={checked}
                      aria-label={`选择 ${item.title}`}
                      onChange={() => toggleOne(item.id)}
                    />
                  </td>
                  <td>
                    <input
                      className="pdpb-inline-input"
                      style={{ minWidth: 0 }}
                      title={item.title}
                      value={item.title}
                      onChange={(e) => updateItem(item.id, { title: e.target.value })}
                    />
                  </td>
                  <td>
                    <select
                      className="pdpb-inline-input"
                      style={{ minWidth: 0 }}
                      value={item.category || CASE_CATEGORIES[0]}
                      onChange={(e) => updateItem(item.id, { category: e.target.value })}
                    >
                      {CASE_CATEGORIES.map((cat) => (
                        <option key={cat} value={cat}>
                          {cat}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td>
                    <div className="ccase-anon-cell">
                      <div className="ccase-anon-seg" role="radiogroup" aria-label={`${item.title} 展示方式`}>
                        <button
                          type="button"
                          role="radio"
                          aria-checked={!isPublic}
                          className={!isPublic ? "is-on" : ""}
                          onClick={() => switchAnonymityMode(item, "anonymous")}
                        >
                          脱敏
                        </button>
                        <button
                          type="button"
                          role="radio"
                          aria-checked={isPublic}
                          className={isPublic ? "is-on is-pub" : ""}
                          onClick={() => switchAnonymityMode(item, "public")}
                        >
                          公开全称
                        </button>
                      </div>
                      <input
                        className="pdpb-inline-input is-compact"
                        style={{ minWidth: 0 }}
                        value={item.customerDisplayName || ""}
                        placeholder={isPublic ? "输入已授权客户全称" : "脱敏称谓（自动拟定）"}
                        title={item.customerDisplayName || ""}
                        onChange={(e) =>
                          updateItem(item.id, {
                            customerDisplayName: e.target.value,
                            isAutoAnonymous: false,
                            ...(isPublic
                              ? { publicClientName: e.target.value }
                              : { anonClientName: e.target.value }),
                          })
                        }
                      />
                    </div>
                  </td>
                  <td>
                    <div className="ccase-prod-cell">
                      {pickedProds.length > 0 ? (
                        <div className="ccase-prod-mini-list">
                          {pickedProds.map((p) => (
                            <span key={p.id} className="ccase-prod-mini-pill" title={p.name}>
                              {p.name}
                            </span>
                          ))}
                        </div>
                      ) : (
                        <span className="ccase-cell-muted">未关联</span>
                      )}
                      <button
                        type="button"
                        className="pdp-link-btn"
                        style={{ fontSize: 11 }}
                        onClick={() => {
                          setProductQuery("");
                          setExpandedProductsId(isProductsOpen ? "" : item.id);
                        }}
                      >
                        {isProductsOpen ? "收起" : pickedProds.length ? `调整(${pickedProds.length}/3)` : "+ 关联产品"}
                      </button>
                    </div>
                  </td>
                  <td>
                    <div className="pdpb-img-cell">
                      {item.images?.length > 0 && (
                        <div className="pdpb-thumb-row">
                          {item.images.slice(0, 2).map((img, idx) => (
                            <span
                              key={img.id}
                              className="pdpb-thumb-wrap"
                              title={idx === 0 ? `首图作封面 · ${img.name}` : img.name}
                            >
                              <img src={img.url} alt={img.name} className="pdpb-mini-img" />
                              {idx === 0 && <i className="pdpb-main-tag">封</i>}
                            </span>
                          ))}
                        </div>
                      )}
                      <div className="ccase-img-cell-ops">
                        {(item.images?.length || 0) < 4 && (
                          <button
                            type="button"
                            className="pdp-link-btn"
                            style={{ fontSize: 11 }}
                            onClick={() => triggerUploadForCase(item.id)}
                          >
                            + 上传
                          </button>
                        )}
                        {item.images?.length > 0 && (
                          <button
                            type="button"
                            className="pdp-link-btn"
                            style={{ fontSize: 11 }}
                            onClick={() => setExpandedImagesId(isImagesOpen ? "" : item.id)}
                          >
                            {isImagesOpen ? "收起" : `管理(${item.images.length})`}
                          </button>
                        )}
                      </div>
                    </div>
                  </td>
                  <td>
                    <div className="ccase-fact-cell">
                      <div className="ccase-fact-struct-wrap">
                        <div className="ccase-fact-struct-lines" title={structuredText}>
                          {factRows.map(([k, v]) => (
                            <div key={k} className="ccase-fact-struct-line">
                              <span className="ccase-fact-struct-k">{k}：</span>
                              <span className="ccase-fact-struct-v">{v}</span>
                            </div>
                          ))}
                        </div>
                        <button
                          type="button"
                          className="pdp-link-btn"
                          style={{ fontSize: 11, flexShrink: 0, whiteSpace: "nowrap" }}
                          onClick={() => setExpandedFactsId(isFactsOpen ? "" : item.id)}
                        >
                          {isFactsOpen ? "收起" : "编辑"}
                        </button>
                      </div>
                      {item.hasMetrics && (
                        <div className="ccase-fact-meta">
                          <span className="ccase-metric-pill">含实测数据</span>
                        </div>
                      )}
                    </div>
                  </td>
                </tr>

                {hasExpandRow && (
                  <tr className="pdpb-expand-row">
                    <td colSpan={7}>
                      <div className="pdpb-expand-box">
                        {isProductsOpen && (
                          <div className="pdpb-expand-section">
                            <div className="pdpb-expand-head">
                              <strong>
                                关联本站产品（已选 {pickedProds.length}/3，生成时将自动引用产品特性与内链）
                              </strong>
                              <button
                                type="button"
                                className="pdp-link-btn"
                                style={{ fontSize: 11 }}
                                onClick={() => setExpandedProductsId("")}
                              >
                                完成收起
                              </button>
                            </div>
                            <div className="ccase-expand-prod-bar">
                              <input
                                className="pdpb-inline-input"
                                style={{ maxWidth: 260 }}
                                value={productQuery}
                                placeholder="搜索本站产品名称…"
                                onChange={(e) => setProductQuery(e.target.value)}
                              />
                              <div className="ccase-expand-prod-grid">
                                {CASE_PRODUCTS.filter(
                                  (prod) =>
                                    !productQuery.trim() ||
                                    prod.name.toLowerCase().includes(productQuery.trim().toLowerCase()),
                                ).map((prod) => {
                                  const on = (item.productIds || []).includes(prod.id);
                                  const disabled = !on && (item.productIds || []).length >= 3;
                                  return (
                                    <button
                                      key={prod.id}
                                      type="button"
                                      disabled={disabled}
                                      className={`ccw-toggle-chip is-sm${on ? " is-on" : ""}`}
                                      onClick={() => toggleCaseProduct(item, prod.id)}
                                    >
                                      {on ? "✓ " : "+ "}
                                      {prod.name}
                                    </button>
                                  );
                                })}
                              </div>
                            </div>
                          </div>
                        )}

                        {isImagesOpen && (
                          <div className="pdpb-expand-section">
                            <div className="pdpb-expand-head">
                              <strong>
                                本案例实拍图（{item.images?.length || 0}/4，首图作为封面图，其余按场景穿插正文）
                              </strong>
                              <div style={{ display: "inline-flex", alignItems: "center", gap: 10 }}>
                                {(item.images?.length || 0) < 4 && (
                                  <button
                                    type="button"
                                    className="pdp-link-btn"
                                    style={{ fontSize: 11 }}
                                    onClick={() => triggerUploadForCase(item.id)}
                                  >
                                    + 继续上传图片
                                  </button>
                                )}
                                <button
                                  type="button"
                                  className="pdp-link-btn"
                                  style={{ fontSize: 11 }}
                                  onClick={() => setExpandedImagesId("")}
                                >
                                  收起
                                </button>
                              </div>
                            </div>
                            {item.images?.length > 0 ? (
                              <div className="pdpb-img-drawer-grid">
                                {item.images.map((img, idx) => (
                                  <div key={img.id} className="pdpb-img-drawer-row">
                                    <img src={img.url} alt={img.name} className="pdpb-mini-img" />
                                    <input
                                      className="pdpb-inline-input is-compact"
                                      style={{ flex: 1, minWidth: 0 }}
                                      value={img.caption || ""}
                                      placeholder="图注"
                                      onChange={(e) => updateImageCaption(item.id, img.id, e.target.value)}
                                    />
                                    {idx === 0 ? (
                                      <span className="pdpb-badge is-pub">封面图</span>
                                    ) : (
                                      <button
                                        type="button"
                                        className="pdp-link-btn"
                                        style={{ fontSize: 11 }}
                                        onClick={() => setCoverImage(item.id, img.id)}
                                      >
                                        设封面
                                      </button>
                                    )}
                                    <button
                                      type="button"
                                      className="pdp-link-btn"
                                      style={{ fontSize: 11, color: "#b91c1c" }}
                                      onClick={() => removeItemImage(item.id, img.id)}
                                    >
                                      移除
                                    </button>
                                  </div>
                                ))}
                              </div>
                            ) : (
                              <div style={{ fontSize: 12, color: "var(--pdp-ink-meta)" }}>
                                暂未上传实拍图，点击上方「+ 继续上传图片」添加。
                              </div>
                            )}
                          </div>
                        )}

                        {isFactsOpen && (
                          <div className="pdpb-expand-section">
                            <div className="pdpb-expand-head">
                              <strong>编辑本案结构化提取事实（按标准 5 项纯文字格式编辑，自动同步生成参数）</strong>
                              <button
                                type="button"
                                className="pdp-link-btn"
                                style={{ fontSize: 11 }}
                                onClick={() => setExpandedFactsId("")}
                              >
                                完成收起
                              </button>
                            </div>
                            <textarea
                              className="pdp-textarea"
                              rows={6}
                              value={structuredText}
                              placeholder="案例名称：...\n客户名称：...\n客户所属行业：...\n核心需求与交付内容：...\n交付成果/量化指标/客户原话：..."
                              onChange={(e) =>
                                updateItem(item.id, parseStructuredFactText(e.target.value, item))
                              }
                            />
                          </div>
                        )}
                      </div>
                    </td>
                  </tr>
                )}
              </Fragment>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
