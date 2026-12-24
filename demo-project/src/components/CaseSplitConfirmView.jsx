import { Fragment, useState } from "react";
import { CASE_CATEGORIES } from "../caseStudyEngine";
import { mergeCaseSplitItems } from "../caseBatchStore";
import "./product-batch-workbench.css";

/**
 * 统一「确认拆案例清单」视图（客户案例遇见多案例时，本地引擎 & 真实 Agent 共用）
 *
 * 针对 B2B 客户案例的专门护栏：
 * - 每一行显性核对「脱敏称谓 / 公开客户全称」，默认脱敏，防止 NDA 泄密
 * - 上传的实拍图默认全部放进「待归属图片池」，强制人工指派所属案例，避免张冠李戴
 * - 严格按客观事实标注「含实测数据」，不贴主观贬义标签；落库不打 AI 标记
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
  pickPurpose = "generate", // 'generate' | 'extract'
}) {
  const [expandedFactsId, setExpandedFactsId] = useState("");
  const [expandedImagesId, setExpandedImagesId] = useState("");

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
    onChangeItems?.(items.map((it) => (it.id === id ? { ...it, ...patch } : it)));
  }

  function handleMergeSelected() {
    if (selectedIds.length < 2) return;
    const primaryId = items.find((it) => selectedIds.includes(it.id))?.id;
    const nextItems = mergeCaseSplitItems(items, selectedIds);
    onChangeItems?.(nextItems);
    onChangeSelectedIds?.(primaryId ? [primaryId] : []);
  }

  function assignImageToCase(imageId, targetCaseId) {
    if (!targetCaseId) return;
    const img = unassignedImages.find((x) => x.id === imageId);
    if (!img) return;
    const cleanImg = {
      id: img.id,
      name: img.name,
      url: img.url,
      caption: img.caption || "",
    };
    onChangeItems?.(
      items.map((it) =>
        it.id === targetCaseId ? { ...it, images: [...(it.images || []), cleanImg] } : it,
      ),
    );
    onChangeUnassignedImages?.(unassignedImages.filter((x) => x.id !== imageId));
  }

  function removeUnassignedImage(imageId) {
    onChangeUnassignedImages?.(unassignedImages.filter((x) => x.id !== imageId));
  }

  function setCoverImage(itemId, imageId) {
    const target = items.find((it) => it.id === itemId);
    if (!target) return;
    const picked = (target.images || []).find((img) => img.id === imageId);
    if (!picked) return;
    const reordered = [picked, ...(target.images || []).filter((img) => img.id !== imageId)];
    updateItem(itemId, { images: reordered });
  }

  function removeItemImage(itemId, imageId) {
    const target = items.find((it) => it.id === itemId);
    if (!target) return;
    updateItem(itemId, {
      images: (target.images || []).filter((img) => img.id !== imageId),
    });
  }

  return (
    <div className="pdpb-parse-wrap">
      <div className="pdpb-parse-bar">
        <div className="pdpb-parse-bar-left">
          <span>
            识别出 <strong>{items.length}</strong> 个独立项目案例，已选 <strong>{selectedIds.length}</strong> 篇
          </span>
          {originHint && <span className="pdpb-origin-hint">{originHint}</span>}
          {publicCount > 0 && (
            <span className="pdpb-badge is-conflict">{publicCount} 篇已设为公开客户全称，请确认已获授权</span>
          )}
        </div>
        <div className="pdpb-parse-bar-right">
          {pickPurpose !== "extract" && selectedIds.length >= 2 && (
            <button type="button" className="pdp-btn is-sm" onClick={handleMergeSelected}>
              合并所选为 1 篇案例 ({selectedIds.length})
            </button>
          )}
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
                        <option key={it.id} value={it.id}>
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

      {/* 统一拆案例确认表 */}
      <table className="pdpb-table">
        <thead>
          <tr>
            <th style={{ width: 34 }}>
              <input
                type="checkbox"
                aria-label="全选拆案例"
                checked={allChecked}
                onChange={(e) => toggleAll(e.target.checked)}
              />
            </th>
            <th style={{ width: 212 }}>案例简称</th>
            <th style={{ width: 114 }}>案例分类</th>
            <th style={{ width: 204 }}>客户展示方式</th>
            <th style={{ width: 84 }}>实拍图</th>
            <th>提取事实要点</th>
          </tr>
        </thead>
        <tbody>
          {items.map((item) => {
            const checked = selectedIds.includes(item.id);
            const isFactsOpen = expandedFactsId === item.id;
            const isImagesOpen = expandedImagesId === item.id;
            const hasExpandRow = isFactsOpen || isImagesOpen;
            const isPublic = item.anonymityMode === "public";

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
                          onClick={() => updateItem(item.id, { anonymityMode: "anonymous" })}
                        >
                          脱敏
                        </button>
                        <button
                          type="button"
                          role="radio"
                          aria-checked={isPublic}
                          className={isPublic ? "is-on is-pub" : ""}
                          onClick={() => updateItem(item.id, { anonymityMode: "public" })}
                        >
                          公开全称
                        </button>
                      </div>
                      <input
                        className="pdpb-inline-input is-compact"
                        style={{ minWidth: 0 }}
                        value={item.customerDisplayName || ""}
                        placeholder={isPublic ? "输入已授权客户全称" : "脱敏称谓（如某煤炭集团）"}
                        title={item.customerDisplayName || ""}
                        onChange={(e) => updateItem(item.id, { customerDisplayName: e.target.value })}
                      />
                    </div>
                  </td>
                  <td>
                    {item.images?.length ? (
                      <div className="pdpb-img-cell">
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
                        <button
                          type="button"
                          className="pdp-link-btn"
                          style={{ fontSize: 11 }}
                          onClick={() => setExpandedImagesId(isImagesOpen ? "" : item.id)}
                        >
                          {isImagesOpen ? "收起" : `管理(${item.images.length})`}
                        </button>
                      </div>
                    ) : (
                      <span style={{ color: "var(--pdp-ink-meta)", fontSize: 11 }}>暂无配图</span>
                    )}
                  </td>
                  <td>
                    <div className="ccase-fact-cell">
                      <div className="pdpb-facts-preview">
                        <span className="pdpb-spec-cell ccase-fact-text" title={item.brief || item.rawSlice}>
                          {item.brief || item.rawSlice}
                        </span>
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
                    <td colSpan={6}>
                      <div className="pdpb-expand-box">
                        {isImagesOpen && item.images?.length > 0 && (
                          <div className="pdpb-expand-section">
                            <div className="pdpb-expand-head">
                              <strong>本案例实拍图（首图作为封面图，其余按场景穿插正文）</strong>
                              <button
                                type="button"
                                className="pdp-link-btn"
                                style={{ fontSize: 11 }}
                                onClick={() => setExpandedImagesId("")}
                              >
                                收起
                              </button>
                            </div>
                            <div className="pdpb-img-drawer-grid">
                              {item.images.map((img, idx) => (
                                <div key={img.id} className="pdpb-img-drawer-row">
                                  <img src={img.url} alt={img.name} className="pdpb-mini-img" />
                                  <span className="pdpb-img-drawer-name" title={img.name}>
                                    {img.name}
                                  </span>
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
                          </div>
                        )}

                        {isFactsOpen && (
                          <div className="pdpb-expand-section">
                            <div className="pdpb-expand-head">
                              <strong>编辑本案事实切片（仅用于生成本篇案例，与其他案例严格隔离）</strong>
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
                              rows={3}
                              value={item.rawSlice || ""}
                              placeholder="补充或核对本案的背景痛点、交付动作、实测数据与客户原话"
                              onChange={(e) =>
                                updateItem(item.id, {
                                  rawSlice: e.target.value,
                                  brief: e.target.value.replace(/\s+/g, " ").trim().slice(0, 72),
                                })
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
