import { useEffect, useMemo, useRef, useState } from "react";
import HonorEditPage from "./HonorEditPage";
import SeoSharePage from "./SeoSharePage";
import CustomerCaseList from "./CustomerCaseList";
import CustomerCaseEdit from "./CustomerCaseEdit";
import {
  FAQ_DIMENSIONS,
  addDraft,
  applyFaqScenario,
  generateFaqs,
  getFaqs,
  planFaqGenerate,
  deleteFaqs,
  publishAllDrafts,
  publishFaq,
  publishFaqs,
  replaceFaqs,
  subscribeFaqs,
  unpublishFaq,
  updateFaq,
} from "../faqStore";
import "./site-manage.css";

const RAIL = [
  ["product", "产品管理"],
  ["content", "内容管理"],
  ["audit", "审核管理"],
  ["form", "表单管理"],
  ["seo", "SEO优化"],
  ["visual", "可视化管理"],
  ["i18n", "国际化翻译"],
  ["setting", "网站设置"],
  ["job", "集团招聘"],
  ["investor", "投资者关系"],
  ["report", "扫码看报告"],
  ["custom", "自定义页"],
  ["cloud", "云资讯"],
];

const CONTENT_TREE = [
  { title: "企业概况", children: ["企业概况", "投资者关系"] },
  { title: "新闻资讯", children: ["新闻资讯", "投资者互动", "工程案例", "生产基地"] },
  { title: "图册展示", children: ["图册展示"] },
  { title: "视频展示", children: ["视频展示"] },
  { title: "企业网点", children: ["网点管理", "名片管理", "门店预约"] },
  { title: "常见问题", children: ["常见问题"] },
  { title: "客户案例", children: ["客户案例"] },
  { title: "文件下载", children: ["文件下载", "线索收集", "密码下载"] },
  { title: "友情链接", children: ["友情链接"] },
  { title: "领导介绍", children: ["领导介绍"] },
  { title: "品牌历史", children: ["品牌历史"] },
  { title: "荣誉资质", children: ["荣誉资质"] },
  { title: "党建频道", children: ["党建频道"] },
  { title: "采购招标", children: ["采购招标", "申请信息"] },
];

const PRODUCT_TREE = ["产品列表", "分类管理", "属性模板", "标记管理", "品牌管理", "筛选管理", "橱窗管理"];
const SEO_TREE = ["网站地图", "城市产品分站", "Robots", "TDK设置", "审核管理", "内页辅助收录", "表单管理"];

const HONORS = [
  ["(CNAS)实验室", "2025-09-04 17:22:11", "企业资质"],
  ["高新技术企业证书", "2024-11-05 11:12:46", "企业荣誉"],
  ["国家知识产权优势企业", "2024-11-05 11:12:20", "企业荣誉"],
  ["AAA级信用企业", "2024-11-05 11:11:58", "企业荣誉"],
  ["我最喜爱的湖北品牌银奖", "2024-11-05 11:10:54", "企业荣誉"],
  ["副理事长单位", "2024-11-05 11:10:23", "企业荣誉"],
  ["中小企业技术中心", "2024-11-05 11:10:13", "企业荣誉"],
  ["一种检测聚氯乙烯或氯化聚氯乙烯熔合度的方法--佛山顾地塑胶有限公司", "2024-09-28 14:26:08", "企业专利"],
  ["一种高强度的模压塑料管材", "2024-09-28 14:25:54", "企业专利"],
  ["一种超韧硬质聚氯乙烯管材配料的制备方法", "2024-09-28 14:25:30", "企业专利"],
];

const NAME_LABEL = {
  荣誉资质: "荣誉名称",
  新闻资讯: "新闻标题",
  图册展示: "图册名称",
  视频展示: "视频名称",
  常见问题: "问题",
  文件下载: "文件名称",
  领导介绍: "姓名",
  友情链接: "链接名称",
};

function RailIcon({ name }) {
  const props = {
    width: 16,
    height: 16,
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: "1.7",
    strokeLinecap: "round",
    strokeLinejoin: "round",
    "aria-hidden": true,
  };
  if (name === "product") {
    return (
      <svg {...props}>
        <path d="M4 7h16v12H4z" />
        <path d="M8 7V5h8v2M8 12h8" />
      </svg>
    );
  }
  if (name === "content") {
    return (
      <svg {...props}>
        <path d="M6 4h9l3 3v13H6z" />
        <path d="M15 4v3h3M8 12h8M8 16h6" />
      </svg>
    );
  }
  if (name === "audit") {
    return (
      <svg {...props}>
        <circle cx="12" cy="12" r="8" />
        <path d="M8.5 12.5l2.2 2.2 4.8-5" />
      </svg>
    );
  }
  if (name === "form") {
    return (
      <svg {...props}>
        <path d="M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01" />
      </svg>
    );
  }
  if (name === "seo") {
    return (
      <svg {...props}>
        <circle cx="12" cy="12" r="7" />
        <circle cx="12" cy="12" r="3" />
        <path d="M12 2v3M12 19v3M2 12h3M19 12h3" />
      </svg>
    );
  }
  if (name === "visual") {
    return (
      <svg {...props}>
        <path d="M4 8V4h4M20 8V4h-4M4 16v4h4M20 16v4h-4" />
      </svg>
    );
  }
  if (name === "i18n") {
    return (
      <svg {...props}>
        <circle cx="12" cy="12" r="8" />
        <path d="M4 12h16M12 4c2.5 2.8 2.5 13.2 0 16M12 4c-2.5 2.8-2.5 13.2 0 16" />
      </svg>
    );
  }
  if (name === "setting") {
    return (
      <svg {...props}>
        <circle cx="12" cy="12" r="3" />
        <path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6l1.4 1.4M17 17l1.4 1.4M18.4 5.6 17 7M7 17l-1.4 1.4" />
      </svg>
    );
  }
  if (name === "vendor") {
    return (
      <svg {...props}>
        <circle cx="12" cy="8" r="3" />
        <path d="M5 19c1.2-3 3.4-4.5 7-4.5S17.8 16 19 19" />
      </svg>
    );
  }
  return (
    <svg {...props}>
      <path d="M7 3h8l4 4v14H7z" />
      <path d="M15 3v4h4" />
    </svg>
  );
}

function Caret({ open }) {
  return (
    <svg className={`sms-caret${open ? " is-open" : ""}`} viewBox="0 0 12 12" aria-hidden>
      <path d="M2.2 4.2 6 8l3.8-3.8" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
    </svg>
  );
}

function findGroup(name) {
  return CONTENT_TREE.find((group) => group.children.includes(name))?.title || name;
}

function contentFromLocation() {
  try {
    const value = new URLSearchParams(window.location.search).get("content");
    if (CONTENT_TREE.some((group) => group.children.includes(value))) return value;
  } catch {
    /* 地址不可读时回到默认栏目 */
  }
  return "荣誉资质";
}

function seoFromLocation() {
  try {
    const value = new URLSearchParams(window.location.search).get("seo");
    if (value === "tdk" || value === "TDK设置") return "TDK设置";
    if (SEO_TREE.includes(value)) return value;
  } catch {
    /* ignore */
  }
  return "TDK设置";
}

function railFromLocation() {
  try {
    const params = new URLSearchParams(window.location.search);
    if (params.get("seo")) return "seo";
    if (params.get("section") === "product" || params.get("pdpOptimize") || params.get("portalProduct")) return "product";
  } catch {
    /* ignore */
  }
  return "content";
}

const FAQ_STEPS = ["读取网站已有内容", "AI 生成常见问题", "核对并发布上线"];

export default function SiteManageShell({ editing, onExitEdit, productList, productEdit }) {
  const initialContent = contentFromLocation();
  const [lang, setLang] = useState("zh");
  const [rail, setRail] = useState(railFromLocation);
  const [opened, setOpened] = useState({ 荣誉资质: true, [findGroup(initialContent)]: true });
  const [contentKey, setContentKey] = useState(initialContent);
  const [productKey, setProductKey] = useState("产品列表");
  const [seoKey, setSeoKey] = useState(seoFromLocation);
  const [keyword, setKeyword] = useState("");
  const [sortDir, setSortDir] = useState("desc");
  const [menu, setMenu] = useState(null);
  const [honor, setHonor] = useState(null);
  const [caseEdit, setCaseEdit] = useState(null);
  const [dockOn, setDockOn] = useState(true);
  const [atTop, setAtTop] = useState(true);
  const stageRef = useRef(null);
  const faqTimers = useRef([]);
  const faqToastTimer = useRef(0);
  const [faqs, setFaqs] = useState(() => getFaqs());
  const [faqConfirm, setFaqConfirm] = useState(false);
  const [faqAdd, setFaqAdd] = useState(false);
  const [faqRun, setFaqRun] = useState(null);
  const [faqToast, setFaqToast] = useState("");
  const [faqForm, setFaqForm] = useState({ question: "", answer: "", dimension: FAQ_DIMENSIONS[0] });
  const [faqEditing, setFaqEditing] = useState(null);
  const [faqSortKey, setFaqSortKey] = useState("time");
  const [faqPage, setFaqPage] = useState(1);
  const [faqPageSize, setFaqPageSize] = useState(10);
  const [faqSelected, setFaqSelected] = useState([]);
  const [faqJump, setFaqJump] = useState("1");
  const [faqStatusFilter, setFaqStatusFilter] = useState("all");
  const railNow = editing ? "product" : rail;
  const productNow = editing ? "产品列表" : productKey;

  useEffect(() => {
    if (editing) {
      setRail("product");
      setProductKey("产品列表");
    }
  }, [editing]);

  useEffect(() => {
    const close = () => setMenu(null);
    window.addEventListener("mousedown", close);
    return () => window.removeEventListener("mousedown", close);
  }, []);

  useEffect(() => subscribeFaqs(setFaqs), []);

  useEffect(() => {
    function onMessage(event) {
      const data = event.data;
      if (!data || data.type !== "growth-faq-sync" || !Array.isArray(data.items)) return;
      replaceFaqs(data.items);
    }
    window.addEventListener("message", onMessage);
    if (window.parent !== window) window.parent.postMessage({ type: "growth-faq-ready" }, "*");
    return () => window.removeEventListener("message", onMessage);
  }, []);

  useEffect(() => () => {
    faqTimers.current.forEach((id) => window.clearTimeout(id));
    window.clearTimeout(faqToastTimer.current);
  }, []);

  const showProductPage = !editing && railNow === "product" && productNow === "产品列表";
  const railLabel = RAIL.find((item) => item[0] === railNow)?.[1] || "内容管理";

  const faqRows = useMemo(() => {
    const list = faqs.filter((row) => {
      const hit = !keyword || row.question.includes(keyword) || row.answer.includes(keyword);
      const statusOk = faqStatusFilter === "all" || row.status === faqStatusFilter;
      return hit && statusOk;
    });
    return [...list].sort((a, b) => {
      const left = faqSortKey === "question" ? a.question : (a.time || "");
      const right = faqSortKey === "question" ? b.question : (b.time || "");
      return sortDir === "desc" ? right.localeCompare(left, "zh") : left.localeCompare(right, "zh");
    });
  }, [faqs, keyword, sortDir, faqSortKey, faqStatusFilter]);
  const faqPageCount = Math.max(1, Math.ceil(faqRows.length / faqPageSize));
  const faqPageNow = Math.min(faqPage, faqPageCount);
  const faqPageRows = faqRows.slice((faqPageNow - 1) * faqPageSize, faqPageNow * faqPageSize);
  const faqPageIds = faqPageRows.map((row) => row.id);
  const faqPageAll = faqPageIds.length > 0 && faqPageIds.every((id) => faqSelected.includes(id));

  const rows = useMemo(() => {
    if (contentKey !== "荣誉资质") return [];
    const list = HONORS.filter((row) => !keyword || row[0].includes(keyword));
    return [...list].sort((a, b) => (sortDir === "desc" ? b[1].localeCompare(a[1]) : a[1].localeCompare(b[1])));
  }, [contentKey, keyword, sortDir]);

  const crumb = railNow === "product"
    ? ["首页", "网站管理", "数字门户全球营销版", "产品管理", productNow]
    : railNow === "content"
      ? (contentKey === "客户案例"
        ? ["首页", "网站管理", "数字门户全球营销版", "客户案例", "客户案例"]
        : ["首页", "网站管理", "数字门户全球营销版", "内容管理", findGroup(contentKey), contentKey])
      : railNow === "seo"
        ? ["首页", "网站管理", "数字门户全球营销版", "SEO优化", seoKey]
        : ["首页", "网站管理", "数字门户全球营销版", railLabel];
  const pageTitle = railNow === "content" ? contentKey : railNow === "product" ? productNow : railLabel;

  function scrollContentTop() {
    const root = stageRef.current;
    if (!root) return;
    const nodes = [root, ...root.querySelectorAll("*")];
    const scroller = nodes.find((el) => el.scrollHeight > el.clientHeight + 8);
    (scroller || root).scrollTo({ top: 0, behavior: "smooth" });
    setAtTop(true);
  }
  const nameLabel = NAME_LABEL[contentKey] || "名称";

  function pickRail(id) {
    setMenu(null);
    setKeyword("");
    setHonor(null);
    setCaseEdit(null);
    if (id === "product") {
      setRail("product");
      setProductKey("产品列表");
      onExitEdit();
      return;
    }
    onExitEdit();
    setRail(id);
  }

  function pickContent(name) {
    setContentKey(name);
    setKeyword("");
    setMenu(null);
    setHonor(null);
    setCaseEdit(null);
    onExitEdit();
  }

  function pickProduct(name) {
    setProductKey(name);
    setKeyword("");
    setMenu(null);
    setHonor(null);
    setCaseEdit(null);
    onExitEdit();
  }

  function showFaqToast(text) {
    window.clearTimeout(faqToastTimer.current);
    setFaqToast(text);
    faqToastTimer.current = window.setTimeout(() => setFaqToast(""), 2400);
  }

  function startFaqGenerate() {
    const plan = planFaqGenerate(getFaqs(), "portal");
    setFaqConfirm(false);
    if (plan.count === 0) {
      showFaqToast("当前没有可补充的新问题");
      return;
    }
    faqTimers.current.forEach((id) => window.clearTimeout(id));
    setFaqRun(0);
    const next = [];
    for (let index = 0; index < FAQ_STEPS.length; index += 1) {
      next.push(window.setTimeout(() => setFaqRun(index + 1), 700 * (index + 1)));
    }
    next.push(window.setTimeout(() => {
      const added = generateFaqs("portal");
      setFaqRun(null);
      showFaqToast(added.length ? `已成功生成并发布 ${added.length} 条常见问题` : "当前没有可补充的新问题");
    }, 700 * FAQ_STEPS.length + 400));
    faqTimers.current = next;
  }

  function openFaqCreate() {
    setFaqEditing(null);
    setFaqForm({ question: "", answer: "", dimension: FAQ_DIMENSIONS[0] });
    setFaqAdd(true);
  }

  function openFaqEdit(row) {
    setFaqEditing(row.id);
    setFaqForm({ question: row.question, answer: row.answer, dimension: row.dimension });
    setFaqAdd(true);
  }

  function saveFaqDraft() {
    const saved = faqEditing ? updateFaq(faqEditing, faqForm) : addDraft(faqForm);
    if (!saved) {
      showFaqToast("请先填写问题和答案");
      return;
    }
    setFaqForm({ question: "", answer: "", dimension: FAQ_DIMENSIONS[0] });
    setFaqEditing(null);
    setFaqAdd(false);
    showFaqToast(faqEditing ? "已保存" : "已保存为草稿，草稿不计入体检达标");
  }

  function toggleFaqSort(key) {
    if (faqSortKey === key) setSortDir((dir) => (dir === "desc" ? "asc" : "desc"));
    else {
      setFaqSortKey(key);
      setSortDir("desc");
    }
    setFaqPage(1);
  }

  function toggleFaqPage(checked) {
    setFaqSelected((current) => (
      checked
        ? [...new Set([...current, ...faqPageIds])]
        : current.filter((id) => !faqPageIds.includes(id))
    ));
  }

  function publishSelectedFaqs() {
    if (!faqSelected.length) {
      showFaqToast("请先选择常见问题");
      return;
    }
    publishFaqs(faqSelected);
    showFaqToast("已发布所选常见问题");
  }

  function deleteSelectedFaqs() {
    if (!faqSelected.length) {
      showFaqToast("请先选择常见问题");
      return;
    }
    deleteFaqs(faqSelected);
    setFaqSelected([]);
    showFaqToast("已删除所选常见问题");
  }

  function jumpFaqPage() {
    const next = Number(faqJump);
    if (!Number.isFinite(next)) return;
    setFaqPage(Math.min(faqPageCount, Math.max(1, next)));
  }

  return (
    <div className="sms">
      {!honor && !caseEdit && <aside className="sms-aside" aria-label="网站管理导航">
        <div className="sms-rail">
          <div className="sms-lang">
            <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden>
              {lang === "zh" ? (
                <>
                  <rect width="16" height="16" rx="1" fill="#de2910" />
                  <path fill="#ffde00" d="M3.2 1.6 3.7 3l1.4.1-1.1.9.4 1.4-1.2-.8-1.2.8.4-1.4-1.1-.9 1.4-.1z" />
                </>
              ) : (
                <>
                  <rect width="16" height="16" fill="#012169" />
                  <path stroke="#fff" strokeWidth="3" d="M0 0l16 16M16 0 0 16" />
                  <path stroke="#c8102e" strokeWidth="1.4" d="M0 0l16 16M16 0 0 16" />
                  <path stroke="#fff" strokeWidth="4" d="M8 0v16M0 8h16" />
                  <path stroke="#c8102e" strokeWidth="2" d="M8 0v16M0 8h16" />
                </>
              )}
            </svg>
            <span>{lang === "zh" ? "中文简体" : "英文"}</span>
            <button type="button" aria-label="切换语言" onClick={() => setLang((v) => (v === "zh" ? "en" : "zh"))}>
              <svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="1.4">
                <path d="M2 5h8l-2-2M12 9H4l2 2" />
              </svg>
            </button>
          </div>
          <div className="sms-rail-list">
            {RAIL.map(([id, label]) => (
              <button
                key={id}
                type="button"
                className={`sms-rail-item${railNow === id ? " is-on" : ""}`}
                onClick={() => pickRail(id)}
              >
                <RailIcon name={id} />
                {label}
              </button>
            ))}
          </div>
        </div>

        {railNow === "content" && (
          <nav className="sms-tree" aria-label="内容管理">
            {CONTENT_TREE.map((group) => {
              const open = !!opened[group.title];
              return (
                <div key={group.title}>
                  <button
                    type="button"
                    className="sms-sub"
                    aria-expanded={open}
                    onClick={() => setOpened((prev) => ({ ...prev, [group.title]: !prev[group.title] }))}
                  >
                    <span>{group.title}</span>
                    <Caret open={open} />
                  </button>
                  {open && group.children.map((child) => (
                    <button
                      key={child}
                      type="button"
                      className={`sms-leaf${contentKey === child ? " is-on" : ""}`}
                      onClick={() => pickContent(child)}
                    >
                      {child}
                    </button>
                  ))}
                </div>
              );
            })}
          </nav>
        )}

        {railNow === "seo" && (
          <nav className="sms-tree" aria-label="SEO优化">
            {SEO_TREE.map((item) => (
              <button
                key={item}
                type="button"
                className={`sms-leaf sms-seo-leaf${seoKey === item ? " is-on" : ""}`}
                onClick={() => setSeoKey(item)}
              >
                {item}
              </button>
            ))}
          </nav>
        )}

        {railNow === "product" && (
          <nav className="sms-tree" aria-label="产品管理">
            {PRODUCT_TREE.map((item) => (
              <button
                key={item}
                type="button"
                className={`sms-leaf${productNow === item ? " is-on" : ""}`}
                style={{ paddingLeft: 20 }}
                onClick={() => pickProduct(item)}
              >
                {item}
              </button>
            ))}
          </nav>
        )}
      </aside>}

      <section className="sms-main">
        {!honor && !caseEdit && <div className="sms-crumb">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden>
            <path d="M12 2a7 7 0 0 0-7 7c0 5.2 7 13 7 13s7-7.8 7-13a7 7 0 0 0-7-7zm0 9.5A2.5 2.5 0 1 1 12 6a2.5 2.5 0 0 1 0 5.5z" />
          </svg>
          {crumb.map((item, index) => (
            <span key={`${item}-${index}`}>
              {index > 0 && <span className="sms-sep">›</span>}
              {index === crumb.length - 1 ? <b>{item}</b> : item}
            </span>
          ))}
          {railNow === "product" && !editing && (
            <button type="button" className="sms-help">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden>
                <circle cx="12" cy="12" r="9" />
                <path d="M9.5 9a2.5 2.5 0 1 1 3.2 2.4c-.7.3-1.2.9-1.2 1.6V14" />
                <path d="M12 17h.01" strokeLinecap="round" />
              </svg>
              查看本页帮助
            </button>
          )}
        </div>}

        <div className="sms-stage" ref={stageRef}>
          {honor ? (
            <HonorEditPage record={honor} onBack={() => setHonor(null)} />
          ) : caseEdit ? (
            <CustomerCaseEdit caseId={caseEdit} onBack={() => setCaseEdit(null)} />
          ) : editing ? productEdit : showProductPage ? productList : railNow === "seo" ? (
            <SeoSharePage menu={seoKey} />
          ) : railNow === "content" && contentKey === "客户案例" ? (
            <CustomerCaseList onOpen={(id) => setCaseEdit(id)} onCreate={() => setCaseEdit("new")} />
          ) : (
            <div className="sms-panel">
              <div className="sms-head">
                <h1 className="sms-title">{pageTitle}</h1>
                <div className="sms-head-tools">
                  <label className="sms-search">
                    <input
                      value={keyword}
                      placeholder="请输入关键词"
                      onChange={(event) => {
                        setKeyword(event.target.value);
                        setFaqPage(1);
                      }}
                    />
                    <button type="button" aria-label="搜索">
                      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                        <circle cx="11" cy="11" r="6" />
                        <path d="M16 16l5 5" />
                      </svg>
                    </button>
                  </label>
                  {contentKey === "常见问题" && (
                    <div className="sms-split" onMouseDown={(event) => event.stopPropagation()}>
                      <button
                        type="button"
                        className="sms-filter"
                        aria-label="筛选"
                        onClick={() => setMenu(menu === "faq-filter" ? null : "faq-filter")}
                      >
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden>
                          <path d="M3 5h18l-7 8v6l-4-2v-4z" />
                        </svg>
                      </button>
                      {menu === "faq-filter" && (
                        <div className="sms-menu" style={{ right: 0, left: "auto" }}>
                          {[
                            ["all", "全部"],
                            ["published", "已发布"],
                            ["draft", "草稿"],
                          ].map(([value, label]) => (
                            <button
                              key={value}
                              type="button"
                              onClick={() => {
                                setFaqStatusFilter(value);
                                setFaqPage(1);
                                setMenu(null);
                              }}
                            >
                              {label}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </div>
              <div className="sms-tools">
                <div className="sms-tool-line">
                  <div className="sms-split" onMouseDown={(event) => event.stopPropagation()}>
                    <button type="button" className="sms-btn-add" onClick={() => contentKey === "常见问题" && openFaqCreate()}>添 加</button>
                    <button
                      type="button"
                      className="sms-btn-caret"
                      aria-label="更多添加方式"
                      onClick={() => setMenu(menu === "add" ? null : "add")}
                    >
                      <Caret open={menu === "add"} />
                    </button>
                    {menu === "add" && (
                      <div className="sms-menu">
                        <button type="button">批量添加</button>
                      </div>
                    )}
                  </div>
                  {contentKey === "常见问题" && (
                    <button type="button" className="sms-btn sms-btn-ai" disabled={faqRun !== null} onClick={() => setFaqConfirm(true)}>AI生成FAQ</button>
                  )}
                  <button type="button" className="sms-btn">分类管理</button>
                  <button type="button" className="sms-btn">回收站</button>
                </div>
                <div className="sms-tool-line">
                  <button type="button" className="sms-btn">排序</button>
                  <div className="sms-split" onMouseDown={(event) => event.stopPropagation()}>
                    <button type="button" className="sms-btn" onClick={() => setMenu(menu === "ops" ? null : "ops")}>
                      更多操作
                      <Caret open={menu === "ops"} />
                    </button>
                    {menu === "ops" && (
                      <div className="sms-menu">
                        <button type="button" onClick={() => contentKey === "常见问题" && publishAllDrafts()}>批量发布</button>
                        <button type="button">批量删除</button>
                        <button type="button">导出</button>
                        {contentKey === "常见问题" && (
                          <>
                            <button type="button" onClick={() => applyFaqScenario("default")}>恢复初始数据</button>
                            <button type="button" onClick={() => applyFaqScenario("drafts")}>切换为 20 条草稿未发布</button>
                          </>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              </div>
              <div
                className="sms-table-wrap"
                onScroll={(event) => setAtTop(event.currentTarget.scrollTop < 8)}
              >
                <table className={`sms-table${contentKey === "常见问题" ? " sms-faq-table" : ""}`}>
                  <thead>
                    {contentKey === "常见问题" ? (
                      <tr>
                        <th style={{ width: 46 }}>
                          <input type="checkbox" aria-label="全选" checked={faqPageAll} onChange={(event) => toggleFaqPage(event.target.checked)} />
                        </th>
                        <th>
                          <button type="button" className="sms-sort" onClick={() => toggleFaqSort("question")}>
                            问题
                            <Caret open={faqSortKey === "question" && sortDir === "asc"} />
                          </button>
                        </th>
                        <th style={{ width: 140 }}>所属分类</th>
                        <th style={{ width: 180 }}>
                          <button type="button" className="sms-sort" onClick={() => toggleFaqSort("time")}>
                            发布时间
                            <Caret open={faqSortKey === "time" && sortDir === "asc"} />
                          </button>
                        </th>
                        <th style={{ width: 120 }}>发布状态</th>
                        <th style={{ width: 120 }}>操作</th>
                      </tr>
                    ) : (
                      <tr>
                        <th style={{ width: 42 }}>
                          <input type="checkbox" aria-label="全选" />
                        </th>
                        <th style={{ width: 110 }}>发布状态</th>
                        <th>
                          <button type="button" className="sms-sort" onClick={() => setSortDir((d) => (d === "desc" ? "asc" : "desc"))}>
                            {railNow === "content" ? nameLabel : "名称"}
                            <Caret open={sortDir === "asc"} />
                          </button>
                        </th>
                        <th style={{ width: 180 }}>发布时间</th>
                        <th style={{ width: 120 }}>分类</th>
                        <th style={{ width: 120 }}>操作</th>
                      </tr>
                    )}
                  </thead>
                  <tbody>
                    {contentKey === "常见问题" ? (
                      faqPageRows.length === 0 ? (
                        <tr>
                          <td className="sms-empty" colSpan={6}>暂无数据</td>
                        </tr>
                      ) : faqPageRows.map((row) => (
                        <tr key={row.id}>
                          <td>
                            <input
                              type="checkbox"
                              aria-label={`选择${row.question}`}
                              checked={faqSelected.includes(row.id)}
                              onChange={(event) => setFaqSelected((current) => (
                                event.target.checked ? [...current, row.id] : current.filter((id) => id !== row.id)
                              ))}
                            />
                          </td>
                          <td className="sms-faq-q">{row.question}</td>
                          <td>常见问题</td>
                          <td>{row.time}</td>
                          <td><span className={`sms-tag${row.status === "draft" ? " is-draft" : ""}`}>{row.status === "published" ? "已发布" : "草稿"}</span></td>
                          <td>
                            <div className="sms-op" onMouseDown={(event) => event.stopPropagation()}>
                              <button type="button" className="sms-link" onClick={() => openFaqEdit(row)}>编辑</button>
                              <span className="sms-gap">|</span>
                              <button type="button" className="sms-link" onClick={() => setMenu(menu === row.id ? null : row.id)}>更多</button>
                              {menu === row.id && (
                                <div className="sms-menu" style={{ right: 0, left: "auto", top: 28 }}>
                                  {row.status === "draft" ? (
                                    <button type="button" onClick={() => publishFaq(row.id)}>发布</button>
                                  ) : (
                                    <button type="button" onClick={() => unpublishFaq(row.id)}>撤销发布</button>
                                  )}
                                  <button type="button" onClick={() => showFaqToast("已记录定时任务")}>定时撤销</button>
                                  <button type="button" onClick={() => showFaqToast("请在分类管理中转移")}>转移</button>
                                  <button type="button" onClick={() => { deleteFaqs([row.id]); setMenu(null); }}>删除</button>
                                </div>
                              )}
                            </div>
                          </td>
                        </tr>
                      ))
                    ) : (
                      <>
                    {rows.length === 0 && (
                      <tr>
                        <td className="sms-empty" colSpan={6}>暂无数据</td>
                      </tr>
                    )}
                    {rows.map((row) => (
                      <tr key={row[0]}>
                        <td><input type="checkbox" aria-label={`选择${row[0]}`} /></td>
                        <td><span className="sms-tag">已发布</span></td>
                        <td>{row[0]}</td>
                        <td>{row[1]}</td>
                        <td>{row[2]}</td>
                        <td>
                          <div className="sms-op" onMouseDown={(event) => event.stopPropagation()}>
                            <button
                              type="button"
                              className="sms-link"
                              onClick={() => setHonor({ name: row[0], time: row[1], category: row[2] })}
                            >
                              编辑
                            </button>
                            <span className="sms-gap">|</span>
                            <button
                              type="button"
                              className="sms-link"
                              onClick={() => setMenu(menu === row[0] ? null : row[0])}
                            >
                              更多
                            </button>
                            {menu === row[0] && (
                              <div className="sms-menu" style={{ right: 0, left: "auto", top: 28 }}>
                                <button type="button">浏览</button>
                                <button type="button">撤销发布</button>
                                <button type="button">定时撤销</button>
                                <button type="button">转移</button>
                              </div>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                      </>
                    )}
                  </tbody>
                </table>
              </div>
              {contentKey === "常见问题" && (
                <div className="sms-foot">
                  <div className="sms-foot-actions">
                    <label>
                      <input type="checkbox" checked={faqPageAll} onChange={(event) => toggleFaqPage(event.target.checked)} />
                      当页全选
                    </label>
                    <button type="button" onClick={publishSelectedFaqs}>发布</button>
                    <button type="button" onClick={() => showFaqToast("已记录定时任务")}>定时任务</button>
                    <button type="button" onClick={() => showFaqToast("已置顶所选常见问题")}>置顶</button>
                    <div className="sms-split" onMouseDown={(event) => event.stopPropagation()}>
                      <button type="button" onClick={() => setMenu(menu === "faq-status" ? null : "faq-status")}>状态</button>
                      {menu === "faq-status" && (
                        <div className="sms-menu" style={{ bottom: 28, top: "auto" }}>
                          <button type="button" onClick={publishSelectedFaqs}>发布</button>
                          <button type="button" onClick={() => { faqSelected.forEach((id) => unpublishFaq(id)); setMenu(null); }}>撤销发布</button>
                        </div>
                      )}
                    </div>
                    <button type="button" onClick={() => showFaqToast("请在分类管理中转移")}>转移</button>
                    <button type="button" onClick={deleteSelectedFaqs}>删除</button>
                  </div>
                  <div className="sms-pager">
                    <span>共 {faqRows.length} 条</span>
                    <select
                      aria-label="每页条数"
                      value={faqPageSize}
                      onChange={(event) => {
                        setFaqPageSize(Number(event.target.value));
                        setFaqPage(1);
                      }}
                    >
                      <option value={10}>10条/页</option>
                      <option value={20}>20条/页</option>
                      <option value={50}>50条/页</option>
                    </select>
                    <button type="button" className="sms-page-btn" aria-label="上一页" disabled={faqPageNow <= 1} onClick={() => setFaqPage(faqPageNow - 1)}>‹</button>
                    <span className="sms-page-current">{faqPageNow}/{faqPageCount}</span>
                    <button type="button" className="sms-page-btn" aria-label="下一页" disabled={faqPageNow >= faqPageCount} onClick={() => setFaqPage(faqPageNow + 1)}>›</button>
                    <span>前往</span>
                    <input
                      aria-label="页码"
                      value={faqJump}
                      onChange={(event) => setFaqJump(event.target.value)}
                      onKeyDown={(event) => event.key === "Enter" && jumpFaqPage()}
                    />
                    <span>页</span>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </section>

      {faqConfirm && (
        <div className="sms-mask">
          <div className="sms-dialog" role="dialog" aria-modal="true">
            <h2>AI生成FAQ</h2>
            <p>将根据网站现有产品、服务、公司实力与案例内容，智能补充常见问题并直接发布，是否继续？</p>
            <div className="sms-dialog-actions">
              <button type="button" className="sms-btn" onClick={() => setFaqConfirm(false)}>取消</button>
              <button type="button" className="sms-btn-add sms-dialog-ok" onClick={startFaqGenerate}>继续</button>
            </div>
          </div>
        </div>
      )}

      {faqAdd && (
        <div className="sms-mask">
          <div className="sms-dialog" role="dialog" aria-modal="true">
            <h2>{faqEditing ? "编辑常见问题" : "新增常见问题"}</h2>
            <p>{faqEditing ? "所属分类：常见问题" : "手动新增先存为草稿，所属分类为常见问题。草稿不计入体检达标。"}</p>
            <div className="sms-form">
              <input value={faqForm.question} placeholder="问题" onChange={(event) => setFaqForm((current) => ({ ...current, question: event.target.value }))} />
              <textarea rows={3} value={faqForm.answer} placeholder="答案" onChange={(event) => setFaqForm((current) => ({ ...current, answer: event.target.value }))} />
            </div>
            <div className="sms-dialog-actions">
              <button type="button" className="sms-btn" onClick={() => setFaqAdd(false)}>取消</button>
              <button type="button" className="sms-btn-add sms-dialog-ok" onClick={saveFaqDraft}>{faqEditing ? "保存" : "保存草稿"}</button>
            </div>
          </div>
        </div>
      )}

      {faqRun !== null && (
        <div className="sms-mask">
          <div className="sms-dialog" role="dialog" aria-modal="true">
            <h2>正在生成并发布</h2>
            <div className="sms-run">
              {FAQ_STEPS.map((step, index) => (
                <div key={step} className={`sms-run-step${index < faqRun ? " is-done" : ""}${index === faqRun ? " is-current" : ""}`}>{step}</div>
              ))}
            </div>
          </div>
        </div>
      )}

      {faqToast ? <div className="sms-toast" role="status">{faqToast}</div> : null}

      {!honor && !caseEdit && dockOn ? (
        <div className="sms-dock">
          <div className="sms-dock-avatar" aria-hidden>
            <svg width="28" height="28" viewBox="0 0 28 28">
              <circle cx="14" cy="11" r="5" fill="#ffe0c2" />
              <path d="M6 26c1.2-6 4-8 8-8s6.8 2 8 8" fill="#1f6feb" />
            </svg>
            <span>运营助手</span>
          </div>
          <div className="sms-dock-card">
            <div className="sms-badge">99+</div>
            <button type="button">业务</button>
            <button type="button">帮助</button>
            <button
              type="button"
              className={atTop ? "sms-dock-muted" : ""}
              onClick={scrollContentTop}
            >
              {atTop ? "不回顶" : "回顶"}
            </button>
            <button type="button" aria-label="收起侧栏" onClick={() => setDockOn(false)}>›</button>
          </div>
        </div>
      ) : !honor && !caseEdit ? (
        <button type="button" className="sms-dock-tab" aria-label="展开运营助手" onClick={() => setDockOn(true)}>‹</button>
      ) : null}
    </div>
  );
}
