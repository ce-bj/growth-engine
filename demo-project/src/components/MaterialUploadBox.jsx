import React, { useId, useRef, useState } from "react";
import "./material-upload-box.css";

export const MATERIAL_MAX_FILES = 10;
export const MATERIAL_ACCEPT =
  ".pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.txt,.md,.csv";
export const MATERIAL_SUPPORTED_EXTS = [
  "pdf",
  "doc",
  "docx",
  "xls",
  "xlsx",
  "ppt",
  "pptx",
  "txt",
  "md",
  "csv",
];
export const MATERIAL_FORMAT_SUMMARY =
  "PDF、Word（doc/docx）、Excel（xls/xlsx）、PPT（ppt/pptx）、TXT、MD、CSV";
export const MATERIAL_FORMAT_SHORT = "PDF / Word / Excel / PPT / TXT / MD / CSV";

export function getFileExt(name = "") {
  const m = String(name).toLowerCase().match(/\.([a-z0-9]+)$/);
  return m ? m[1] : "";
}

export function formatFileSize(bytes = 0) {
  const n = Number(bytes) || 0;
  if (n < 1024) return `${n}B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(n < 10 * 1024 ? 1 : 0)}KB`;
  return `${(n / (1024 * 1024)).toFixed(1)}MB`;
}

export function getFileBadgeKind(name = "") {
  const ext = getFileExt(name);
  if (ext === "pdf") return { label: "PDF", cls: "is-pdf" };
  if (ext === "doc" || ext === "docx") return { label: "WORD", cls: "is-doc" };
  if (ext === "xls" || ext === "xlsx" || ext === "csv") {
    return { label: ext === "csv" ? "CSV" : "XLS", cls: "is-xls" };
  }
  if (ext === "ppt" || ext === "pptx") return { label: "PPT", cls: "is-ppt" };
  return { label: (ext || "FILE").toUpperCase().slice(0, 4), cls: "is-txt" };
}

/**
 * 将拖入或选中的本地文件按文档 / 图片 / 不支持分流，同时按数量上限裁剪。
 */
export function partitionMaterialFiles(
  fileList,
  { existingCount = 0, maxFiles = MATERIAL_MAX_FILES, allowImages = false } = {},
) {
  const incoming = Array.from(fileList || []);
  const docs = [];
  const images = [];
  const rejected = [];
  let overflowCount = 0;

  const remainingSlots = Math.max(0, maxFiles - existingCount);

  incoming.forEach((file) => {
    const ext = getFileExt(file.name);
    const isDoc =
      MATERIAL_SUPPORTED_EXTS.includes(ext) ||
      (file.type && file.type.startsWith("text/"));
    const isImage =
      (file.type && file.type.startsWith("image/")) ||
      ["png", "jpg", "jpeg", "webp", "gif", "bmp"].includes(ext);

    if (isDoc) {
      if (docs.length < remainingSlots) {
        docs.push(file);
      } else {
        overflowCount += 1;
      }
      return;
    }
    if (allowImages && isImage) {
      images.push(file);
      return;
    }
    rejected.push(file);
  });

  return { docs, images, rejected, overflowCount };
}

function hasDraggedFiles(event) {
  const types = Array.from(event?.dataTransfer?.types || []);
  return types.includes("Files");
}

function UploadClipIcon() {
  return (
    <svg
      className="mub-btn-ico"
      viewBox="0 0 16 16"
      width="14"
      height="14"
      fill="none"
      aria-hidden="true"
    >
      <path
        d="M8 11V3.2M8 3.2L4.9 6.3M8 3.2L11.1 6.3M2.8 10.6v1.6c0 .7.5 1.2 1.2 1.2h8c.7 0 1.2-.5 1.2-1.2v-1.6"
        stroke="currentColor"
        strokeWidth="1.45"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function DropTrayIllustration() {
  return (
    <svg
      className="mub-drop-ico"
      viewBox="0 0 64 52"
      width="56"
      height="46"
      fill="none"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id="mubGradGlow" x1="32" y1="6" x2="32" y2="44" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#3b82f6" stopOpacity="0.06" />
          <stop offset="100%" stopColor="#2563eb" stopOpacity="0.22" />
        </linearGradient>
        <linearGradient id="mubGradDoc" x1="22" y1="6" x2="42" y2="28" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#60a5fa" />
          <stop offset="100%" stopColor="#2563eb" />
        </linearGradient>
      </defs>
      {/* 柔和汇聚光束 */}
      <path d="M12 10L52 10L41 36H23L12 10Z" fill="url(#mubGradGlow)" />
      {/* 左侧小文档 */}
      <rect
        x="11"
        y="12"
        width="12"
        height="15"
        rx="2.5"
        transform="rotate(-14 11 12)"
        fill="#dbeafe"
        stroke="#93c5fd"
        strokeWidth="1.2"
      />
      {/* 右侧小文档 */}
      <rect
        x="43"
        y="9"
        width="11"
        height="14"
        rx="2.5"
        transform="rotate(15 43 9)"
        fill="#e0e7ff"
        stroke="#a5b4fc"
        strokeWidth="1.2"
      />
      {/* 居中主文档 */}
      <rect
        x="24"
        y="6"
        width="16"
        height="20"
        rx="3"
        fill="url(#mubGradDoc)"
      />
      <path d="M28 12.5H36M28 16.5H34" stroke="#ffffff" strokeWidth="1.5" strokeLinecap="round" opacity="0.9" />
      {/* 落入托盘箭头 */}
      <path
        d="M32 29V39M32 39L27.5 34.8M32 39L36.5 34.8"
        stroke="#2563eb"
        strokeWidth="2.1"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      {/* 底部托盘 */}
      <path
        d="M15 39.5V43.5C15 45.2 16.3 46.5 18 46.5H46C47.7 46.5 49 45.2 49 43.5V39.5"
        stroke="#2563eb"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

/**
 * 通用“文本输入 + 上传文件 + 全框拖拽落放”素材框组件。
 * 用于客户案例与产品详情的素材录入，统一上传心智。
 */
export default function MaterialUploadBox({
  id,
  value = "",
  onChange,
  placeholder = "粘贴素材内容，或直接拖入本地文件",
  rows = 4,
  files = [],
  onFilesSelected,
  onRemoveFile,
  collapsed = false,
  onExpand,
  collapsedPreview = "",
  collapsedEmptyText = "+ 粘贴内容，或拖入 / 上传文件",
  maxFiles = MATERIAL_MAX_FILES,
  accept = MATERIAL_ACCEPT,
  formatSummary = MATERIAL_FORMAT_SUMMARY,
  formatShort = MATERIAL_FORMAT_SHORT,
  allowImages = false,
  rightActions = null,
  footerExtra = null,
  variant = "case",
}) {
  const inputRef = useRef(null);
  const dragDepthRef = useRef(0);
  const [isDragging, setIsDragging] = useState(false);
  const tooltipId = useId();

  function handleDragEnter(event) {
    if (!hasDraggedFiles(event)) return;
    event.preventDefault();
    event.stopPropagation();
    dragDepthRef.current += 1;
    setIsDragging(true);
  }

  function handleDragOver(event) {
    if (!hasDraggedFiles(event)) return;
    event.preventDefault();
    event.stopPropagation();
    if (event.dataTransfer) {
      event.dataTransfer.dropEffect = "copy";
    }
    if (!isDragging) setIsDragging(true);
  }

  function handleDragLeave(event) {
    if (!hasDraggedFiles(event)) return;
    event.preventDefault();
    event.stopPropagation();
    dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
    if (dragDepthRef.current === 0) {
      setIsDragging(false);
    }
  }

  function handleDrop(event) {
    if (!hasDraggedFiles(event)) return;
    event.preventDefault();
    event.stopPropagation();
    dragDepthRef.current = 0;
    setIsDragging(false);
    const dropped = Array.from(event.dataTransfer?.files || []);
    if (!dropped.length) return;
    if (collapsed && typeof onExpand === "function") {
      onExpand();
    }
    if (typeof onFilesSelected === "function") {
      onFilesSelected(dropped);
    }
  }

  function handleInputChange(event) {
    const selected = Array.from(event.target.files || []);
    event.target.value = "";
    if (!selected.length) return;
    if (typeof onFilesSelected === "function") {
      onFilesSelected(selected);
    }
  }

  if (collapsed) {
    const fileSummary = files.length
      ? `已上传 ${files.length} 个文件：${files.map((f) => f.name).join("、")}`
      : "";
    const previewLine = collapsedPreview || fileSummary;
    return (
      <button
        type="button"
        className={`mub-collapsed mub-variant-${variant}${isDragging ? " is-dragging" : ""}`}
        onClick={onExpand}
        onDragEnter={handleDragEnter}
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
      >
        {isDragging ? (
          <span className="mub-collapsed-drop">
            <UploadClipIcon />
            松开鼠标，上传文件到此处（{formatShort}）
          </span>
        ) : previewLine ? (
          <span className="mub-collapsed-preview">{previewLine}</span>
        ) : (
          <span className="mub-collapsed-empty">{collapsedEmptyText}</span>
        )}
      </button>
    );
  }

  return (
    <div
      className={`mub-box mub-variant-${variant}${isDragging ? " is-dragging" : ""}`}
      onDragEnter={handleDragEnter}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
    >
      {files.length > 0 && (
        <div className="mub-files" aria-label="已上传文件">
          {files.map((item) => {
            const badge = getFileBadgeKind(item.name);
            const isParsing = item.status === "parsing";
            const isError = item.status === "error";
            const hasWarn = !isParsing && !isError && Boolean(item.warning);
            const metaText = isParsing
              ? "解析中…"
              : isError
                ? item.shortWarning || "解析失败"
                : hasWarn
                  ? item.shortWarning || (item.charCount === 0 ? "未提取到文字" : "解析提示")
                  : item.size > 0
                    ? formatFileSize(item.size)
                    : "";
            const chipTitle = [
              item.name,
              !isParsing && !isError && (item.charCount > 0 || item.imageCount > 0)
                ? `后端已解析 ${item.charCount > 0 ? `${item.charCount.toLocaleString()} 字` : "0 字"}${item.imageCount > 0 ? ` · 提取 ${item.imageCount} 张图片` : ""}`
                : "",
              item.warning || "",
              item.preview ? `摘要：${item.preview}` : "",
            ]
              .filter(Boolean)
              .join("\n");
            return (
              <span
                key={item.id}
                className={`mub-file-chip${isParsing ? " is-parsing" : ""}${isError ? " is-error" : ""}${hasWarn ? " is-warn" : ""}`}
                title={chipTitle}
              >
                <span className={`mub-file-badge ${badge.cls}`}>{badge.label}</span>
                <span className="mub-file-name">{item.name}</span>
                {metaText && <span className="mub-file-size">{metaText}</span>}
                {typeof onRemoveFile === "function" && (
                  <button
                    type="button"
                    className="mub-file-del"
                    aria-label={`移除 ${item.name}`}
                    onClick={() => onRemoveFile(item.id)}
                  >
                    ×
                  </button>
                )}
              </span>
            );
          })}
        </div>
      )}

      <textarea
        id={id}
        className="mub-textarea"
        rows={rows}
        value={value}
        placeholder={placeholder}
        onChange={(e) => onChange?.(e.target.value)}
      />

      <div className="mub-foot">
        <div className="mub-foot-left">
          <span className="mub-upload-wrap">
            <button
              type="button"
              className="mub-upload-btn"
              aria-describedby={tooltipId}
              onClick={() => inputRef.current?.click()}
            >
              <UploadClipIcon />
              <span>上传文件</span>
            </button>
            <span id={tooltipId} role="tooltip" className="mub-tooltip">
              <span className="mub-tooltip-title">支持点击上传或直接拖拽至输入框</span>
              <span className="mub-tooltip-desc">支持格式：{formatSummary}</span>
              <span className="mub-tooltip-meta">
                单次最多 {maxFiles} 个文件
                {allowImages ? "；拖入图片将自动归入实拍图" : "，支持多文件合并解析"}
              </span>
            </span>
          </span>
          <span className="mub-drag-hint">支持拖拽本地文件至此</span>
          <input
            ref={inputRef}
            type="file"
            accept={accept}
            multiple
            hidden
            onChange={handleInputChange}
          />
        </div>
        {rightActions && <div className="mub-foot-right">{rightActions}</div>}
      </div>

      {footerExtra}

      {isDragging && (
        <div className="mub-drop-overlay" aria-live="polite">
          <div className="mub-drop-inner">
            <DropTrayIllustration />
            <div className="mub-drop-title">松开鼠标，上传文件到此处</div>
            <div className="mub-drop-sub">
              支持 {formatShort} · 最多 {maxFiles} 个文件
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
