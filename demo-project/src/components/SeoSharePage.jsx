import { useState } from "react";
import "./seo-share.css";

const TABS = ["首页设置", "应用设置", "其他页面设置", "待优化TDK"];
const TITLE_OPTIONS = [
  ["site", "网站名称"],
  ["page", "页面标题"],
  ["custom", "自定义"],
];
const IMAGE_OPTIONS = [
  ["logo", "公司logo"],
  ["first", "页面首图"],
  ["none", "不显示图片"],
];
const SITE_NAME = "镀锌钢板生产厂家";

const DEFAULTS = {
  titleMode: "site",
  customTitle: "",
  description: "",
  imageMode: "logo",
};

function previewTitle(form) {
  if (form.titleMode === "page") return "首页";
  if (form.titleMode === "custom") return form.customTitle || SITE_NAME;
  return SITE_NAME;
}

function previewDesc(form) {
  return form.description.trim() || SITE_NAME;
}

function SelectField({ value, options, onChange }) {
  return (
    <select value={value} onChange={(event) => onChange(event.target.value)}>
      {options.map(([id, label]) => (
        <option key={id} value={id}>{label}</option>
      ))}
    </select>
  );
}

function WechatMark() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden>
      <circle cx="8" cy="8" r="8" fill="#07c160" />
      <path fill="#fff" d="M6.2 6.1a.7.7 0 1 1 0-1.4.7.7 0 0 1 0 1.4zm2.6 0a.7.7 0 1 1 0-1.4.7.7 0 0 1 0 1.4zM4.6 9.6c.2-.8.9-1.4 2-1.4.3 0 .6 0 .8.1-.2.4-.3.8-.3 1.2 0 .3 0 .6.1.8-1.5.1-2.5-.2-2.6-.7zm4.2-1.3c1.5 0 2.7.8 2.7 1.8s-1.2 1.8-2.7 1.8c-.3 0-.5 0-.8-.1l-1 .6.2-.7c-.6-.4-1.1-1-1.1-1.6 0-1 .1-1.8 2.7-1.8z" />
    </svg>
  );
}

function PersonMark() {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden>
      <circle cx="12" cy="9" r="3.2" fill="#c0c4cc" />
      <path d="M6 19c1.2-3 3.2-4.4 6-4.4s4.8 1.4 6 4.4" fill="#c0c4cc" />
    </svg>
  );
}

export default function SeoSharePage({ menu }) {
  const [tab, setTab] = useState("首页设置");
  const [form, setForm] = useState(DEFAULTS);
  const [toast, setToast] = useState("");

  if (menu !== "TDK设置") {
    return (
      <div className="seo-page">
        <div className="seo-card">
          <div className="seo-card-title">
            <i />
            <h2>{menu}</h2>
          </div>
          <p className="seo-empty">此栏目暂无配置项。</p>
        </div>
      </div>
    );
  }

  const title = previewTitle(form);
  const desc = previewDesc(form);

  function patch(next) {
    setForm((current) => ({ ...current, ...next }));
  }

  function save() {
    setToast("已保存");
    window.setTimeout(() => setToast(""), 1600);
  }

  return (
    <div className="seo-page">
      <div className="seo-tabs" role="tablist">
        {TABS.map((item) => (
          <button key={item} type="button" role="tab" aria-selected={tab === item} className={tab === item ? "is-on" : ""} onClick={() => setTab(item)}>
            {item}
          </button>
        ))}
      </div>
      {tab === "首页设置" ? (
        <>
          <section className="seo-card">
            <div className="seo-card-head">
              <div className="seo-card-title">
                <i />
                <div>
                  <h2>TDK设置</h2>
                  <p>管理页面在搜索引擎中的显示方式</p>
                </div>
              </div>
              <button type="button" className="seo-btn">设置</button>
            </div>
          </section>
          <section className="seo-card">
            <div className="seo-card-head">
              <div className="seo-card-title">
                <i />
                <h2>社交媒体分享设置</h2>
              </div>
              <div className="seo-actions">
                <button type="button" className="seo-btn" onClick={() => setForm(DEFAULTS)}>取消</button>
                <button type="button" className="seo-btn is-primary" onClick={save}>保存</button>
              </div>
            </div>
            <div className="seo-share">
              <div className="seo-form">
                <div className="seo-field">
                  <label>分享标题</label>
                  <div className="seo-control">
                    <SelectField value={form.titleMode} options={TITLE_OPTIONS} onChange={(titleMode) => patch({ titleMode })} />
                    {form.titleMode === "custom" ? (
                      <input value={form.customTitle} placeholder="请输入分享标题" onChange={(event) => patch({ customTitle: event.target.value })} />
                    ) : null}
                    <button type="button" className="seo-reset" onClick={() => patch({ titleMode: DEFAULTS.titleMode, customTitle: "" })}>恢复默认</button>
                  </div>
                </div>
                <div className="seo-field">
                  <label>分享描述</label>
                  <div className="seo-control">
                    <textarea
                      rows={5}
                      placeholder="<网站名称>+<主营业务介绍>"
                      value={form.description}
                      onChange={(event) => patch({ description: event.target.value })}
                    />
                    <button type="button" className="seo-reset" onClick={() => patch({ description: "" })}>恢复默认</button>
                  </div>
                </div>
                <div className="seo-field">
                  <label>分享图片</label>
                  <div className="seo-control">
                    <SelectField value={form.imageMode} options={IMAGE_OPTIONS} onChange={(imageMode) => patch({ imageMode })} />
                    <button type="button" className="seo-reset" onClick={() => patch({ imageMode: DEFAULTS.imageMode })}>恢复默认</button>
                  </div>
                </div>
              </div>
              <aside className="seo-preview" aria-label="分享预览">
                <h3>分享预览</h3>
                <div className="seo-channel">
                  <div className="seo-channel-name"><WechatMark /> 微信</div>
                  <div className="seo-wx">
                    <strong>{title}</strong>
                    {form.imageMode === "none" ? null : (
                      <span className="seo-thumb" aria-hidden><PersonMark /></span>
                    )}
                  </div>
                  <p className="seo-warn">
                    因微信平台限制，微信分享样式生效的前置条件如下：
                    <br />
                    1、授权已认证的微信公众号，并在公众号内对相应JS安全域名，您可在“微信公众号”菜单内配置。
                    <button type="button">立即前往</button>
                    <br />
                    2、请通过微信扫描二维码打开页面后再分享（直接复制链接再分享，分享样式无法生效）
                  </p>
                </div>
                <div className="seo-channel">
                  <div className="seo-channel-name"><span className="seo-fb">f</span> Facebook</div>
                  <div className="seo-social">
                    {form.imageMode === "none" ? null : <span className="seo-cover" aria-hidden><PersonMark /></span>}
                    <strong>{title}</strong>
                    <span>{desc}</span>
                  </div>
                </div>
                <div className="seo-channel">
                  <div className="seo-channel-name"><span className="seo-x">X</span> X</div>
                  <div className="seo-social is-x">
                    <strong>{title}</strong>
                    <span>{desc}</span>
                  </div>
                </div>
              </aside>
            </div>
          </section>
          <section className="seo-card">
            <div className="seo-card-title">
              <i />
              <h2>结构化数据设置</h2>
            </div>
          </section>
        </>
      ) : (
        <section className="seo-card">
          <div className="seo-card-title">
            <i />
            <h2>{tab}</h2>
          </div>
          <p className="seo-empty">此页暂无待配置项。</p>
        </section>
      )}
      {toast ? <div className="seo-toast" role="status">{toast}</div> : null}
    </div>
  );
}
