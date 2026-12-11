# -*- coding: utf-8 -*-
"""演示站点的网站档案与产品目录，与前端 caseStudyEngine.js 保持一致。"""
from __future__ import annotations

PRODUCTS = [
    {
        "id": "p-overlimit",
        "name": "非现场治超综合执法系统",
        "spec": "不停车称重超限检测、北斗动态终端核验、大件运输许可自动比对、源头企业电子围栏",
        "href": "#product/overlimit",
    },
    {
        "id": "p-freight",
        "name": "营运车辆联网联控平台",
        "spec": "重点营运车辆实时定位、历史轨迹回查、疲劳/超速分级预警闭环",
        "href": "#product/freight",
    },
    {
        "id": "p-road",
        "name": "智慧公路管养与运行监测平台",
        "spec": "路网运行状态监测、养护巡检工单闭环、极端天气保通联动调度",
        "href": "#product/road",
    },
    {
        "id": "p-rural",
        "name": "四好农村路综合信息化系统",
        "spec": "农村公路路产台账、乡村养护巡查与安防设施一张图管理",
        "href": "#product/rural",
    },
    {
        "id": "p-taxi",
        "name": "出租车服务管理信息系统",
        "spec": "巡游出租出车率、电召调度与服务质量考核",
        "href": "#product/taxi",
    },
    {
        "id": "p-waterway",
        "name": "数字航道综合管理平台",
        "spec": "航道尺度监测、航标遥测与船闸运行调度",
        "href": "#product/waterway",
    },
    {
        "id": "p-build",
        "name": "公路建管养一体化平台",
        "spec": "建设进度、质量安全与养护计划同一套台账",
        "href": "#product/build",
    },
    {
        "id": "p-tunnel",
        "name": "隧道结构健康监测系统",
        "spec": "衬砌变形、渗漏水与机电设备状态在线监测",
        "href": "#product/tunnel",
    },
    {
        "id": "p-bus",
        "name": "公交智能调度系统",
        "spec": "线路发车计划、到站预测与客流热力分析",
        "href": "#product/bus",
    },
    {
        "id": "p-bridge",
        "name": "桥梁健康监测系统",
        "spec": "挠度、索力与伸缩缝状态监测及预警",
        "href": "#product/bridge",
    },
]

ARCHIVE = {
    "siteName": "中交智运数字门户官网",
    "brand": "中交智运",
    "company": "中交智运科技有限公司",
    "enBrand": "ZJZY ITS",
    "enCompany": "ZJZY Intelligent Transport Tech Co., Ltd.",
    "location": "重庆",
    "founded": "2009",
    "phone": "400-800-1960",
    "contactUrl": "#contact",
    "fields": {
        "companyInfo": {
            "label": "公司信息",
            "value": "中交智运科技有限公司，2009 年成立于重庆，面向交通运输主管部门与公路管养单位交付智慧交运与智慧路网系统。方案咨询 400-800-1960。",
            "enValue": "ZJZY Intelligent Transport Tech Co., Ltd., founded in 2009 in Chongqing, delivering smart transport and highway systems for transport authorities.",
        },
        "certificates": {
            "label": "资质证书",
            "value": "CMMI 3 级、信息系统建设和服务能力 CS3、ISO 9001",
            "enValue": "CMMI Level 3, CS3, and ISO 9001.",
        },
        "brand": {
            "label": "品牌",
            "value": "对外品牌统一为「中交智运」，表述专业克制，面向政企与工程采购。",
            "enValue": "Public brand name is ZJZY ITS, with a restrained engineering tone for government and project buyers.",
        },
        "mainBusiness": {
            "label": "主营业务",
            "value": "面向省市县交通运输局、公路事业发展中心与高速公路运营单位，交付非现场治超、营运车辆联网联控、智慧公路管养与四好农村路信息化。",
            "enValue": "Non-stop overlimit enforcement, commercial fleet monitoring, smart highway operations, and rural road information systems for transport authorities.",
        },
        "advantages": {
            "label": "产品与服务优势",
            "value": "省市县多级部署、称重站点接入及驻场联调",
            "enValue": "Multi-tier deployment, weigh-in-motion integration, and on-site commissioning.",
        },
    },
}

OWN_NAMES = ("中交智运", "中交智运科技有限公司", "ZJZY")


def product_by_id(product_id: str) -> dict | None:
    for item in PRODUCTS:
        if item["id"] == product_id:
            return item
    return None


def archive_text(enabled_keys: list[str] | None, *, english: bool = False) -> str:
    keys = list(ARCHIVE["fields"]) if enabled_keys is None else enabled_keys
    lines = [
        f"站点：{ARCHIVE['siteName']}",
        f"品牌：{ARCHIVE['enBrand'] if english else ARCHIVE['brand']}",
        f"企业：{ARCHIVE['enCompany'] if english else ARCHIVE['company']}",
    ]
    for key in keys:
        field = ARCHIVE["fields"].get(key)
        if not field:
            continue
        value = field["enValue"] if english else field["value"]
        lines.append(f"- {field['label']}：{value}")
    return "\n".join(lines)


def product_lines(product_ids: list[str] | None = None) -> str:
    chosen = []
    if product_ids:
        for pid in product_ids:
            item = product_by_id(pid)
            if item:
                chosen.append(item)
    else:
        chosen = PRODUCTS
    if not chosen:
        return "（未选择关联产品）"
    return "\n".join(
        f"- {item['id']}｜{item['name']}｜{item['spec']}" for item in chosen
    )
