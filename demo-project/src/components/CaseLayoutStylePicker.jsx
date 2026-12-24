import { CASE_LAYOUT_STYLES, CASE_THEME_COLORS } from "../caseStudyEngine";

function resolvePalette(themeColor) {
  const key = String(themeColor || "#2563eb").trim().toLowerCase();
  return CASE_THEME_COLORS.find((c) => c.value === key) || CASE_THEME_COLORS[0];
}

/** 极简微缩版式骨架图：让 B2B 客户 0.5 秒直观看出发到官网上长什么样 */
function LayoutWireframeSvg({ styleId, themeColor }) {
  const pal = resolvePalette(themeColor);

  if (styleId === "case_review") {
    return (
      <svg className="ccase-wf-svg" viewBox="0 0 156 76" fill="none" aria-hidden="true">
        {/* 顶部项目速览卡（随选中网站主色实时变色） */}
        <rect x="6" y="5" width="144" height="20" rx="3" fill={pal.tint} stroke={pal.border} />
        <rect x="11" y="9" width="22" height="3" rx="1.5" fill={pal.accent} />
        <rect x="11" y="15" width="38" height="6" rx="1.5" fill="#ffffff" stroke={pal.border} strokeWidth="0.7" />
        <rect x="54" y="15" width="42" height="6" rx="1.5" fill="#ffffff" stroke={pal.border} strokeWidth="0.7" />
        <rect x="101" y="15" width="44" height="6" rx="1.5" fill="#ffffff" stroke={pal.border} strokeWidth="0.7" />
        {/* 左色条小标题 + 正文线 */}
        <rect x="6" y="30" width="2.5" height="7" rx="1" fill={pal.accent} />
        <rect x="12" y="31.5" width="46" height="4" rx="1.5" fill="#334155" />
        <rect x="6" y="41" width="138" height="2.6" rx="1.3" fill="#cbd5e1" />
        <rect x="6" y="46" width="112" height="2.6" rx="1.3" fill="#cbd5e1" />
        {/* 客户原话左竖线引用块 + 右侧问答卡片 */}
        <rect x="6" y="53" width="70" height="17" rx="2.5" fill={pal.tint} />
        <rect x="6" y="53" width="2.5" height="17" rx="1" fill={pal.accent} />
        <rect x="13" y="58" width="54" height="2.5" rx="1.2" fill="#475569" />
        <rect x="13" y="63" width="38" height="2.2" rx="1.1" fill="#94a3b8" />
        <rect x="82" y="53" width="68" height="17" rx="2.5" fill="#f8fafc" stroke="#e2e8f0" />
        <rect x="87" y="58" width="42" height="2.5" rx="1.2" fill="#334155" />
        <rect x="87" y="63" width="56" height="2.2" rx="1.1" fill="#94a3b8" />
      </svg>
    );
  }

  if (styleId === "native_html") {
    return (
      <svg className="ccase-wf-svg" viewBox="0 0 156 76" fill="none" aria-hidden="true">
        {/* 纯净白底无边框：裸标题 + 细线表 + 段落 + 实拍图框 */}
        <rect x="8" y="8" width="52" height="4.5" rx="1.5" fill="#334155" />
        <rect x="8" y="16" width="140" height="2.6" rx="1.3" fill="#cbd5e1" />
        <rect x="8" y="21.5" width="122" height="2.6" rx="1.3" fill="#cbd5e1" />
        {/* 无装饰原生基础表格 */}
        <rect x="8" y="29" width="140" height="16" rx="1" fill="#ffffff" stroke="#cbd5e1" strokeWidth="0.9" />
        <line x1="8" y1="37" x2="148" y2="37" stroke="#e2e8f0" strokeWidth="0.9" />
        <line x1="56" y1="29" x2="56" y2="45" stroke="#e2e8f0" strokeWidth="0.9" />
        <rect x="13" y="32" width="24" height="2.4" rx="1" fill="#64748b" />
        <rect x="62" y="32" width="54" height="2.4" rx="1" fill="#94a3b8" />
        <rect x="13" y="40" width="28" height="2.4" rx="1" fill="#64748b" />
        <rect x="62" y="40" width="66" height="2.4" rx="1" fill="#94a3b8" />
        {/* 第二段纯语义文本 */}
        <rect x="8" y="52" width="44" height="4" rx="1.5" fill="#334155" />
        <rect x="8" y="59.5" width="136" height="2.6" rx="1.3" fill="#cbd5e1" />
        <rect x="8" y="65" width="98" height="2.6" rx="1.3" fill="#cbd5e1" />
      </svg>
    );
  }

  // plain_text：极简纯文本
  return (
    <svg className="ccase-wf-svg" viewBox="0 0 156 76" fill="none" aria-hidden="true">
      <rect x="8" y="9" width="46" height="4" rx="1.5" fill="#475569" />
      <rect x="8" y="17" width="138" height="2.6" rx="1.3" fill="#cbd5e1" />
      <rect x="8" y="22.5" width="128" height="2.6" rx="1.3" fill="#cbd5e1" />
      <rect x="8" y="28" width="94" height="2.6" rx="1.3" fill="#cbd5e1" />

      <rect x="8" y="38" width="42" height="4" rx="1.5" fill="#475569" />
      <circle cx="10.5" cy="48.3" r="1.6" fill="#64748b" />
      <rect x="16" y="47" width="118" height="2.6" rx="1.3" fill="#cbd5e1" />
      <circle cx="10.5" cy="54.8" r="1.6" fill="#64748b" />
      <rect x="16" y="53.5" width="106" height="2.6" rx="1.3" fill="#cbd5e1" />
      <circle cx="10.5" cy="61.3" r="1.6" fill="#64748b" />
      <rect x="16" y="60" width="92" height="2.6" rx="1.3" fill="#cbd5e1" />
    </svg>
  );
}

/**
 * 客户案例可视化版式选择器（卡片态 & 预览工具条态）
 * - 3 种直观版式：项目复盘风 / 官网原生排版 / 极简纯文本
 * - 选中「项目复盘风」时支持 5 套 B2B 官网主题色一键跟随
 * - 选中「极简纯文本」且存在图片时支持勾选是否保留实拍图
 */
export default function CaseLayoutStylePicker({
  variant = "cards", // 'cards' | 'toolbar'
  value = "case_review",
  onChange,
  themeColor = "#2563eb",
  onThemeColorChange,
  keepImagesInPlain = true,
  onKeepImagesChange,
  imageCount = 0,
  disabled = false,
  extraAction = null,
}) {
  if (variant === "toolbar") {
    return (
      <div className="ccase-style-toolbar">
        <span className="ccase-style-tb-label">展示版式</span>
        <div className="pdp-seg" role="radiogroup" aria-label="案例展示版式">
          {CASE_LAYOUT_STYLES.map((style) => (
            <button
              key={style.id}
              type="button"
              role="radio"
              aria-checked={value === style.id}
              className={value === style.id ? "is-on" : ""}
              disabled={disabled}
              title={style.desc}
              onClick={() => onChange?.(style.id)}
            >
              {style.label}
            </button>
          ))}
        </div>

        {value === "case_review" && onThemeColorChange && (
          <div className="ccase-color-dots" role="radiogroup" aria-label="网站主色">
            {CASE_THEME_COLORS.map((c) => {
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
                  className={`ccase-color-dot${on ? " is-on" : ""}`}
                  style={{ "--dot-color": c.value }}
                  onClick={() => onThemeColorChange(c.value)}
                />
              );
            })}
          </div>
        )}

        {value === "plain_text" && imageCount > 0 && onKeepImagesChange && (
          <label className="pdp-plain-img-check">
            <input
              type="checkbox"
              checked={keepImagesInPlain}
              disabled={disabled}
              onChange={(e) => onKeepImagesChange(e.target.checked)}
            />
            <span>保留 {imageCount} 张实拍图</span>
          </label>
        )}

        {extraAction}
      </div>
    );
  }

  return (
    <div className="ccase-style-field">
      <div className="ccase-style-head">
        <span className="ccase-style-title">展示版式</span>
      </div>

      <div className="ccase-style-cards" role="radiogroup" aria-label="官网展示版式">
        {CASE_LAYOUT_STYLES.map((style) => {
          const on = value === style.id;
          return (
            <button
              key={style.id}
              type="button"
              role="radio"
              aria-checked={on}
              disabled={disabled}
              className={`ccase-style-card${on ? " is-on" : ""}`}
              onClick={() => onChange?.(style.id)}
            >
              <div className="ccase-style-wf">
                <LayoutWireframeSvg styleId={style.id} themeColor={themeColor} />
              </div>
              <div className="ccase-style-card-meta">
                <div className="ccase-style-card-row">
                  <strong>{style.label}</strong>
                  <span className={`ccase-style-tag${style.id === "case_review" ? " is-rec" : ""}`}>
                    {style.badge}
                  </span>
                </div>
                <p>{style.desc}</p>
              </div>
            </button>
          );
        })}
      </div>

      {value === "case_review" && onThemeColorChange && (
        <div className="ccase-style-extra-row">
          <span className="ccase-style-extra-label">主题色</span>
          <div className="ccase-color-pills" role="radiogroup" aria-label="主题色">
            {CASE_THEME_COLORS.map((c) => {
              const on = String(themeColor || "#2563eb").toLowerCase() === c.value;
              return (
                <button
                  key={c.value}
                  type="button"
                  role="radio"
                  aria-checked={on}
                  disabled={disabled}
                  className={`ccase-color-pill${on ? " is-on" : ""}`}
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

      {value === "plain_text" && imageCount > 0 && onKeepImagesChange && (
        <div className="ccase-style-extra-row">
          <label className="pdp-plain-img-check">
            <input
              type="checkbox"
              checked={keepImagesInPlain}
              disabled={disabled}
              onChange={(e) => onKeepImagesChange(e.target.checked)}
            />
            <span>保留 {imageCount} 张实拍图</span>
          </label>
        </div>
      )}
    </div>
  );
}
