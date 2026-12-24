import { Fragment, useState } from "react";
import { PRODUCT_CATEGORIES } from "../pdpGenerator";
import { composeFactsText, mergeParsedItems, resolveConflictOnItem } from "../batchTaskStore";
import "./product-batch-workbench.css";

/**
 * 统一「拆品确认清单」视图（单品被动拆多品 & 二期批量新建主动拆品 100% 共用）
 * 严格写库边界 + 选项 B：
 * - 仅写入「产品名称」「产品概述」「产品详情」（+ 产品分类），并将首张关联配图写入「产品图片」主图
 * - 不往动态「属性模板」里填写；所有规格参数要点按内容规范统一写入「产品详情」
 */
export default function ProductSplitConfirmView({
  items = [],
  selectedIds = [],
  onChangeItems,
  onChangeSelectedIds,
  unassignedImages = [],
  onChangeUnassignedImages,
  sharedText = "",
  onChangeSharedText,
  sourceSummary = "",
  originHint = "",
}) {
  const [expandedFactsId, setExpandedFactsId] = useState("");
  const [expandedConflictId, setExpandedConflictId] = useState("");
  const [expandedImagesId, setExpandedImagesId] = useState("");
  const [sharedOpen, setSharedOpen] = useState(Boolean(sharedText?.trim()));

  const allChecked = items.length > 0 && selectedIds.length === items.length;
  const unresolvedConflictCount = items.reduce(
    (sum, it) => sum + (it.conflicts || []).filter((c) => !c.resolved).length,
    0,
  );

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
    const nextItems = mergeParsedItems(items, selectedIds);
    onChangeItems?.(nextItems);
    onChangeSelectedIds?.(primaryId ? [primaryId] : []);
  }

  function assignImageToProduct(imageId, targetProductId) {
    if (!targetProductId) return;
    const img = unassignedImages.find((x) => x.id === imageId);
    if (!img) return;
    const cleanImg = { id: img.id, name: img.name, url: img.url, caption: img.caption || img.name };
    if (targetProductId === "__ALL__") {
      onChangeItems?.(
        items.map((it) => ({
          ...it,
          images: [...(it.images || []), { ...cleanImg, id: `${cleanImg.id}-${it.id}` }],
          sources: [...new Set([...(it.sources || []), "全批共用图"])],
        })),
      );
    } else {
      onChangeItems?.(
        items.map((it) =>
          it.id === targetProductId
            ? {
                ...it,
                images: [...(it.images || []), cleanImg],
                sources: [...new Set([...(it.sources || []), "手动归属图"])],
              }
            : it,
        ),
      );
    }
    onChangeUnassignedImages?.(unassignedImages.filter((x) => x.id !== imageId));
  }

  function removeUnassignedImage(imageId) {
    onChangeUnassignedImages?.(unassignedImages.filter((x) => x.id !== imageId));
  }

  function setPrimaryImage(itemId, imageId) {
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

  function handleResolveConflict(itemId, conflictId, choiceIndex) {
    onChangeItems?.(
      items.map((it) => (it.id === itemId ? resolveConflictOnItem(it, conflictId, choiceIndex) : it)),
    );
  }

  return (
    <div className="pdpb-parse-wrap">
      <div className="pdpb-parse-bar">
        <div className="pdpb-parse-bar-left">
          <span>
            识别出 <strong>{items.length}</strong> 个产品，已选 <strong>{selectedIds.length}</strong> 个
          </span>
          {originHint && <span className="pdpb-origin-hint">{originHint}</span>}
          {unresolvedConflictCount > 0 && (
            <span className="pdpb-badge is-conflict">发现 {unresolvedConflictCount} 项跨源字段冲突</span>
          )}
        </div>
        <div className="pdpb-parse-bar-right">
          {selectedIds.length >= 2 && (
            <button type="button" className="pdp-btn is-sm" onClick={handleMergeSelected}>
              合并所选为 1 个产品 ({selectedIds.length})
            </button>
          )}
          {sourceSummary && <span className="pdpb-source-meta">{sourceSummary}</span>}
        </div>
      </div>

      {/* 待归属图片池 */}
      {unassignedImages.length > 0 && (
        <div className="pdpb-unassigned-box">
          <div className="pdpb-unassigned-head">
            <strong>待归属图片 ({unassignedImages.length})</strong>
          </div>
          <div className="pdpb-unassigned-list">
            {unassignedImages.map((img) => (
              <div key={img.id} className="pdpb-unassigned-card">
                <img src={img.url} alt={img.name} className="pdpb-unassigned-thumb" />
                <div className="pdpb-unassigned-info">
                  <div className="pdpb-unassigned-name" title={img.name}>
                    {img.name}
                  </div>
                  <div className="pdpb-unassigned-reason">{img.reason || "请指定归属产品"}</div>
                  <div className="pdpb-unassigned-ops">
                    <select
                      className="pdpb-inline-input is-compact"
                      defaultValue=""
                      aria-label={`为 ${img.name} 选择归属产品`}
                      onChange={(e) => {
                        if (e.target.value) assignImageToProduct(img.id, e.target.value);
                      }}
                    >
                      <option value="">选择归属产品…</option>
                      {items.map((it) => (
                        <option key={it.id} value={it.id}>
                          {it.title}
                        </option>
                      ))}
                      <option value="__ALL__">设为全批共用图（全部产品）</option>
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

      {/* 统一拆品确认表 */}
      <table className="pdpb-table">
        <thead>
          <tr>
            <th style={{ width: 34 }}>
              <input
                type="checkbox"
                aria-label="全选拆品"
                checked={allChecked}
                onChange={(e) => toggleAll(e.target.checked)}
              />
            </th>
            <th style={{ width: 262 }}>产品名称</th>
            <th style={{ width: 142 }}>产品分类</th>
            <th style={{ width: 114 }}>关联配图</th>
            <th>提取事实要点（写入概述与详情）</th>
            <th style={{ width: 156 }}>来源溯源与冲突</th>
          </tr>
        </thead>
        <tbody>
          {items.map((item) => {
            const checked = selectedIds.includes(item.id);
            const factsText = composeFactsText(item);
            const conflicts = item.conflicts || [];
            const unresolved = conflicts.filter((c) => !c.resolved);
            const isFactsOpen = expandedFactsId === item.id;
            const isConflictOpen = expandedConflictId === item.id;
            const isImagesOpen = expandedImagesId === item.id;

            const hasExpandRow = isFactsOpen || isConflictOpen || isImagesOpen;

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
                      title={item.title}
                      value={item.title}
                      onChange={(e) => updateItem(item.id, { title: e.target.value })}
                    />
                  </td>
                  <td>
                    <select
                      className="pdpb-inline-input"
                      style={{ minWidth: 0 }}
                      value={item.categoryName}
                      onChange={(e) => updateItem(item.id, { categoryName: e.target.value })}
                    >
                      {PRODUCT_CATEGORIES.map((cat) => (
                        <option key={cat} value={cat}>
                          {cat}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td>
                    {item.images?.length ? (
                      <div className="pdpb-img-cell">
                        <div className="pdpb-thumb-row">
                          {item.images.slice(0, 2).map((img, idx) => (
                            <span key={img.id} className="pdpb-thumb-wrap" title={idx === 0 ? `首图写入主图 · ${img.name}` : img.name}>
                              <img src={img.url} alt={img.name} className="pdpb-mini-img" />
                              {idx === 0 && <i className="pdpb-main-tag">主</i>}
                            </span>
                          ))}
                          {item.images.length > 2 && <span className="pdpb-img-more">+{item.images.length - 2}</span>}
                        </div>
                        <button
                          type="button"
                          className="pdp-link-btn"
                          style={{ fontSize: 11 }}
                          onClick={() => setExpandedImagesId(isImagesOpen ? "" : item.id)}
                        >
                          {isImagesOpen ? "收起配图" : `管理(${item.images.length})`}
                        </button>
                      </div>
                    ) : (
                      <span style={{ color: "var(--pdp-ink-meta)", fontSize: 11 }}>暂无配图</span>
                    )}
                  </td>
                  <td>
                    <div className="pdpb-facts-preview">
                      <span className="pdpb-spec-cell" title={factsText}>
                        {factsText ? factsText.replace(/\n+/g, " · ") : "（暂无要点，可点击补充）"}
                      </span>
                      <button
                        type="button"
                        className="pdp-link-btn"
                        style={{ fontSize: 11, flexShrink: 0 }}
                        onClick={() => setExpandedFactsId(isFactsOpen ? "" : item.id)}
                      >
                        {isFactsOpen ? "收起" : "编辑"}
                      </button>
                    </div>
                  </td>
                  <td>
                    <div className="pdpb-source-cell">
                      <div className="pdpb-source-tags">
                        {(item.sources || []).length > 0 ? (
                          item.sources.map((src) => (
                            <span key={src} className="pdpb-src-pill" title={src}>
                              {src}
                            </span>
                          ))
                        ) : (
                          <span className="pdpb-src-pill">原始素材</span>
                        )}
                      </div>
                      {conflicts.length > 0 && (
                        <button
                          type="button"
                          className={`pdpb-conflict-btn${unresolved.length > 0 ? " is-warn" : " is-done"}`}
                          onClick={() => setExpandedConflictId(isConflictOpen ? "" : item.id)}
                        >
                          {unresolved.length > 0
                            ? `${unresolved.length} 项冲突 · 去确认`
                            : `冲突已确认 (${conflicts.length})`}
                        </button>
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
                              <strong>配图管理（首图将写入系统「产品图片」主图，其余图按需插入详情）</strong>
                              <button type="button" className="pdp-link-btn" style={{ fontSize: 11 }} onClick={() => setExpandedImagesId("")}>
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
                                    <span className="pdpb-badge is-pub">主图</span>
                                  ) : (
                                    <button
                                      type="button"
                                      className="pdp-link-btn"
                                      style={{ fontSize: 11 }}
                                      onClick={() => setPrimaryImage(item.id, img.id)}
                                    >
                                      设主图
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
                              <strong>编辑提取事实要点（规格参数、卖点场景与交付要求均统一写入概述与详情）</strong>
                              <button type="button" className="pdp-link-btn" style={{ fontSize: 11 }} onClick={() => setExpandedFactsId("")}>
                                完成收起
                              </button>
                            </div>
                            <textarea
                              className="pdp-textarea"
                              rows={3}
                              value={factsText}
                              placeholder="输入用于生成产品概述与产品详情的规格、卖点、场景或交付要点"
                              onChange={(e) =>
                                updateItem(item.id, {
                                  factsText: e.target.value,
                                  specs: "",
                                  highlightsAndScenes: "",
                                  serviceAndDelivery: "",
                                })
                              }
                            />
                          </div>
                        )}

                        {isConflictOpen && conflicts.length > 0 && (
                          <div className="pdpb-expand-section is-conflict">
                            <div className="pdpb-expand-head">
                              <strong>跨源字段冲突消解（点击选择要采纳的事实来源）</strong>
                              <button type="button" className="pdp-link-btn" style={{ fontSize: 11 }} onClick={() => setExpandedConflictId("")}>
                                收起
                              </button>
                            </div>
                            <div className="pdpb-conflict-grid">
                              {conflicts.map((cf) => (
                                <div key={cf.id} className="pdpb-conflict-card">
                                  <div className="pdpb-conflict-title">
                                    <strong>{cf.field}</strong>
                                    <span>{cf.resolved ? "已选定" : "请选择采纳哪一来源"}</span>
                                  </div>
                                  <div className="pdpb-conflict-opts is-inline">
                                    {(cf.options || []).map((opt, optIdx) => {
                                      const on = cf.selectedIndex === optIdx;
                                      return (
                                        <button
                                          key={opt.source}
                                          type="button"
                                          className={`pdpb-conflict-opt${on ? " is-on" : ""}`}
                                          onClick={() => handleResolveConflict(item.id, cf.id, optIdx)}
                                        >
                                          <span className="pdpb-conflict-opt-src">{opt.source}</span>
                                          <span className="pdpb-conflict-opt-val">{opt.value}</span>
                                        </button>
                                      );
                                    })}
                                  </div>
                                </div>
                              ))}
                            </div>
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

      {/* 全批共用信息（选填，例如通用交付/质保/工厂工艺） */}
      {onChangeSharedText && (
        <div className="pdpb-shared-strip">
          <div className="pdp-label-row">
            <span className="pdp-label" style={{ fontSize: 12 }}>
              全批共用事实（工艺 / 包装 / 质保）
            </span>
            <button
              type="button"
              className="pdp-link-btn"
              style={{ fontSize: 12 }}
              onClick={() => setSharedOpen((v) => !v)}
            >
              {sharedOpen ? "收起" : sharedText?.trim() ? "展开查看" : "+ 补充共用信息"}
            </button>
          </div>
          {sharedOpen && (
            <textarea
              className="pdp-textarea"
              rows={2}
              value={sharedText}
              placeholder="补充本批产品共用的制造工艺、质检标准、包装与售后说明（自动融入各产品详情）"
              onChange={(e) => onChangeSharedText(e.target.value)}
            />
          )}
        </div>
      )}
    </div>
  );
}
