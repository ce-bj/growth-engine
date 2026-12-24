import { PDP_LAYOUT_STYLES, PDP_THEME_COLORS, resolvePdpThemePalette } from "../pdpGenerator";
import "./product-batch-workbench.css";

/** 极简微缩产品详情版式骨架图：0.5 秒直观看出发到官网上的最终版式 */
function ProductWireframeSvg({ styleId, themeColor }) {
  const pal = resolvePdpThemePalette(themeColor);

  if (styleId === "structured") {
    return (
      <svg className="pdp-wf-svg" viewBox="0 0 156 76" fill="none" aria-hidden="true">
        {/* 顶部核心概述卡（随主题色实时变色） */}
        <rect x="6" y="5" width="144" height="17" rx="3" fill={pal.tint} stroke={pal.border} />
        <rect x="11" y="9" width="28" height="3" rx="1.5" fill={pal.accent} />
        <rect x="11" y="14.5" width="128" height="2.4" rx="1.2" fill="#94a3b8" />
        {/* 左色条标题 + 规格参数表 */}
        <rect x="6" y="26.5" width="2.5" height="6.5" rx="1" fill={pal.accent} />
        <rect x="12" y="28" width="38" height="3.5" rx="1.4" fill="#334155" />
        <rect x="6" y="35.5" width="144" height="16" rx="2" fill="#ffffff" stroke="#e2e8f0" strokeWidth="0.9" />
        <rect x="6" y="35.5" width="144" height="5.5" rx="1.5" fill={pal.tint} />
        <line x1="6" y1="41" x2="150" y2="41" stroke="#e2e8f0" strokeWidth="0.8" />
        <line x1="6" y1="46.2" x2="150" y2="46.2" stroke="#f1f5f9" strokeWidth="0.8" />
        <line x1="52" y1="35.5" x2="52" y2="51.5" stroke="#e2e8f0" strokeWidth="0.8" />
        <rect x="11" y="37.2" width="22" height="2" rx="1" fill={pal.accent} />
        <rect x="57" y="37.2" width="36" height="2" rx="1" fill={pal.accent} />
        <rect x="11" y="42.7" width="26" height="2" rx="1" fill="#64748b" />
        <rect x="57" y="42.7" width="66" height="2" rx="1" fill="#94a3b8" />
        <rect x="11" y="47.8" width="20" height="2" rx="1" fill="#64748b" />
        <rect x="57" y="47.8" width="54" height="2" rx="1" fill="#94a3b8" />
        {/* 选型边界主色左竖线块 + 右侧采购问答卡 */}
        <rect x="6" y="55.5" width="70" height="15" rx="2.5" fill={pal.tint} />
        <rect x="6" y="55.5" width="2.5" height="15" rx="1" fill={pal.accent} />
        <rect x="13" y="59.5" width="52" height="2.4" rx="1.1" fill="#475569" />
        <rect x="13" y="64.2" width="38" height="2" rx="1" fill="#94a3b8" />
        <rect x="82" y="55.5" width="68" height="15" rx="2.5" fill="#f8fafc" stroke="#e2e8f0" />
        <rect x="87" y="59.5" width="40" height="2.4" rx="1.1" fill="#334155" />
        <rect x="87" y="64.2" width="56" height="2" rx="1" fill="#94a3b8" />
      </svg>
    );
  }

  if (styleId === "minimal") {
    return (
      <svg className="pdp-wf-svg" viewBox="0 0 156 76" fill="none" aria-hidden="true">
        {/* 官网原生排版：裸标题 + 细线基础表 + 语义段落 */}
        <rect x="8" y="8" width="50" height="4.2" rx="1.5" fill="#334155" />
        <rect x="8" y="16" width="140" height="2.5" rx="1.2" fill="#cbd5e1" />
        <rect x="8" y="21.5" width="118" height="2.5" rx="1.2" fill="#cbd5e1" />
        <rect x="8" y="29" width="140" height="17" rx="1" fill="#ffffff" stroke="#cbd5e1" strokeWidth="0.9" />
        <line x1="8" y1="37.5" x2="148" y2="37.5" stroke="#e2e8f0" strokeWidth="0.9" />
        <line x1="56" y1="29" x2="56" y2="46" stroke="#e2e8f0" strokeWidth="0.9" />
        <rect x="13" y="32.2" width="24" height="2.2" rx="1" fill="#64748b" />
        <rect x="62" y="32.2" width="58" height="2.2" rx="1" fill="#94a3b8" />
        <rect x="13" y="40.8" width="28" height="2.2" rx="1" fill="#64748b" />
        <rect x="62" y="40.8" width="68" height="2.2" rx="1" fill="#94a3b8" />
        <rect x="8" y="52.5" width="44" height="3.8" rx="1.4" fill="#334155" />
        <rect x="8" y="59.8" width="136" height="2.5" rx="1.2" fill="#cbd5e1" />
        <rect x="8" y="65.2" width="96" height="2.5" rx="1.2" fill="#cbd5e1" />
      </svg>
    );
  }

  // plain：极简纯文本
  return (
    <svg className="pdp-wf-svg" viewBox="0 0 156 76" fill="none" aria-hidden="true">
      <rect x="8" y="9" width="46" height="4" rx="1.5" fill="#475569" />
      <rect x="8" y="17" width="138" height="2.5" rx="1.2" fill="#cbd5e1" />
      <rect x="8" y="22.5" width="126" height="2.5" rx="1.2" fill="#cbd5e1" />
      <rect x="8" y="28" width="92" height="2.5" rx="1.2" fill="#cbd5e1" />
      <rect x="8" y="38" width="42" height="4" rx="1.5" fill="#475569" />
      <circle cx="10.5" cy="48.3" r="1.6" fill="#64748b" />
      <rect x="16" y="47" width="118" height="2.5" rx="1.2" fill="#cbd5e1" />
      <circle cx="10.5" cy="54.8" r="1.6" fill="#64748b" />
      <rect x="16" y="53.5" width="104" height="2.5" rx="1.2" fill="#cbd5e1" />
      <circle cx="10.5" cy="61.3" r="1.6" fill="#64748b" />
      <rect x="16" y="60" width="90" height="2.5" rx="1.2" fill="#cbd5e1" />
    </svg>
  );
}

/**
 * 通用产品详情可视化展示版式选择器（与客户案例版式选择器视觉同源）
 * - variant="field" / "cards": 表单准备态（3 张微缩骨架图版式卡片 + 5 色主题色胶囊）
 * - variant="toolbar": 预览页 / 样板页 / 草稿箱顶栏（0 成本实时秒切版式与主题色）
 */
export default function ProductLayoutStyleBar({
  value = "structured",
  onChange,
  themeColor = "#2563eb",
  onThemeColorChange,
  keepImagesInPlain = true,
  onKeepImagesChange,
  imageCount = 0,
  variant = "field", // 'field' | 'cards' | 'toolbar'
  disabled = false,
  extraAction = null,
}) {
  if (variant === "toolbar") {
    return (
      <div className="pdp-style-toolbar">
        <span className="pdp-style-toolbar-label">展示版式</span>
        <div className="pdp-seg" role="radiogroup" aria-label="产品详情展示版式">
          {PDP_LAYOUT_STYLES.map((style) => (
            <button
              key={style.id}
              type="button"
              role="radio"
              aria-checked={value === style.id}
              className={value === style.id ? "is-on" : ""}
              title={style.desc}
              disabled={disabled}
              onClick={() => onChange?.(style.id)}
            >
              {style.label}
            </button>
          ))}
        </div>

        {value === "structured" && onThemeColorChange && (
          <div className="pdp-color-dots" role="radiogroup" aria-label="网站主色">
            {PDP_THEME_COLORS.map((c) => {
              const on = String(themeColor || "#2563eb").toLowerCase() === c.value;
              return (
                <button
                  key={c.value}
                  type="button"
                  role="radio"
                  aria-checked={on}
                  aria-label={`主色：${c.label}`}
                  title={`跟随网站主色：${c.label}`}
                  disabled={disabled}
                  className={`pdp-color-dot${on ? " is-on" : ""}`}
                  style={{ "--dot-color": c.value }}
                  onClick={() => onThemeColorChange(c.value)}
                />
              );
            })}
          </div>
        )}

        {value === "plain" && imageCount > 0 && onKeepImagesChange && (
          <label className="pdp-plain-img-check" title="关闭后极简纯文本输出中将不附带图片">
            <input
              type="checkbox"
              checked={keepImagesInPlain}
              disabled={disabled}
              onChange={(e) => onKeepImagesChange(e.target.checked)}
            />
            <span>保留 {imageCount} 张图片</span>
          </label>
        )}

        {extraAction}
      </div>
    );
  }

  return (
    <div className="pdp-style-field">
      <div className="pdp-style-head">
        <span className="pdp-style-title">展示版式</span>
      </div>

      <div className="pdp-style-cards" role="radiogroup" aria-label="产品详情展示版式">
        {PDP_LAYOUT_STYLES.map((style) => {
          const on = value === style.id;
          return (
            <button
              key={style.id}
              type="button"
              role="radio"
              aria-checked={on}
              disabled={disabled}
              className={`pdp-style-card${on ? " is-on" : ""}`}
              onClick={() => onChange?.(style.id)}
            >
              <div className="pdp-style-wf">
                <ProductWireframeSvg styleId={style.id} themeColor={themeColor} />
              </div>
              <div className="pdp-style-card-meta">
                <div className="pdp-style-card-row">
                  <strong>{style.label}</strong>
                  <span className={`pdp-style-tag${style.id === "structured" ? " is-rec" : ""}`}>
                    {style.badge}
                  </span>
                </div>
                <p>{style.desc}</p>
              </div>
            </button>
          );
        })}
      </div>

      {value === "structured" && onThemeColorChange && (
        <div className="pdp-style-extra-row">
          <span className="pdp-style-extra-label">主题色</span>
          <div className="pdp-color-pills" role="radiogroup" aria-label="主题色">
            {PDP_THEME_COLORS.map((c) => {
              const on = String(themeColor || "#2563eb").toLowerCase() === c.value;
              return (
                <button
                  key={c.value}
                  type="button"
                  role="radio"
                  aria-checked={on}
                  disabled={disabled}
                  className={`pdp-color-pill${on ? " is-on" : ""}`}
                  onClick={() => onThemeColorChange(c.value)}
                >
                  <i style={{ background: c.value }} aria-hidden="true" />
                  <span>{c.label}</span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {value === "plain" && imageCount > 0 && onKeepImagesChange && (
        <div className="pdp-style-extra-row">
          <label className="pdp-plain-img-check">
            <input
              type="checkbox"
              checked={keepImagesInPlain}
              disabled={disabled}
              onChange={(e) => onKeepImagesChange(e.target.checked)}
            />
            <span>保留 {imageCount} 张图片</span>
          </label>
        </div>
      )}
    </div>
  );
}
