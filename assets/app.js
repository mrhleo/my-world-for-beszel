"use strict";
/* My World for Beszel · 液体玻璃我的家 —— 原生 JS，零依赖。
   独立静态前端，读 Beszel Hub 的 PocketBase API 展示家庭设备：
     POST /api/collections/users/auth-with-password   Beszel 账号登录拿 token
     GET  /api/collections/systems/records            设备列表 + info 实时指标
     GET  /api/collections/system_details/records     静态信息（主机名/系统/CPU…）
     GET  /api/collections/system_stats/records       历史指标（详情曲线）
     GET  /api/collections/containers/records         Docker 容器（计数）
   未配置 beszelUrl 或未登录时自动演示模式（虚构家里设备，界面明确标注）。
   所有服务端字符串一律用 textContent 渲染，不拼 innerHTML。 */
const SHORT = "my-world-beszel";
const CFG = (typeof window !== "undefined" && window.MY_WORLD_CONFIG) || {};
const DEFAULTS = {
  color_mode: CFG.colorMode || "auto", accent: CFG.accent || "aurora", notice: "",
  footer: CFG.footer || "",
};
const params = new URLSearchParams(location.search);
const BESZEL_URL = String(CFG.beszelUrl || "").replace(/\/+$/, "");
let DEMO = params.get("demo") === "1" || !BESZEL_URL || !localStorage.getItem(SHORT + ":token");

const state = {
  config: { ...DEFAULTS }, me: null, nodes: null, error: null,
  search: "", status: "all", sort: localStorage.getItem(SHORT + ":sort") || "default",
  group: null, location: null,
  detailId: null, detailHours: 6, connected: false,
};
const $ = (id) => document.getElementById(id);
const els = {};
["siteName","siteSub","connBadge","connText","demoBanner","notice","errorBar","errorText","retryBtn","loginBtn",
 "panels","topoTag","topoStage","topoFoot","locTag","locStage","locFoot",
 "trafficTag","trafficStage","trafficFoot","statusTag","statusStage","statusFoot","modeBtn","search","sort","filterRow","groups","locations","resultMeta","grid","empty","emptyTitle","emptyText","footerText",
 "detail","detailTitle","detailSub","detailBody","detailClose",
 "login","loginForm","loginEmail","loginPassword","loginError","loginClose","logoutBtn"].forEach((id) => { els[id] = $(id); });

/* ---------- 小工具 ---------- */
function el(tag, cls, text) {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text != null) n.textContent = String(text);
  return n;
}
const num = (v) => (typeof v === "number" && Number.isFinite(v) ? v : null);
const str = (v) => (typeof v === "string" ? v : "");
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

function bytes(n, base) {
  base = base === 1000 ? 1000 : 1024;
  if (!num(n) || n < 1) return "0 B";
  const units = ["B", "KB", "MB", "GB", "TB", "PB"];
  const i = Math.min(Math.floor(Math.log(n) / Math.log(base)), units.length - 1);
  const v = n / base ** i;
  return v.toFixed(i === 0 ? 0 : v >= 100 ? 0 : v >= 10 ? 1 : 2) + " " + units[i];
}
const rate = (n) => bytes(n) + "/s";
const pct = (used, total) => (num(used) != null && num(total) > 0 ? (used / total) * 100 : null);
const fmtPct = (p) => (p == null ? "—" : (p >= 100 ? Math.round(p) : p.toFixed(1)) + "%");
function duration(sec) {
  if (!num(sec) || sec < 0) return "—";
  sec = Math.floor(sec);
  const d = Math.floor(sec / 86400), h = Math.floor(sec % 86400 / 3600), m = Math.floor(sec % 3600 / 60);
  if (d > 0) return d + " 天 " + h + " 小时";
  if (h > 0) return h + " 小时 " + m + " 分";
  if (m > 0) return m + " 分钟";
  return sec + " 秒";
}
function offlineLabel(node) {
  return num(node.offline_ago) ? "离线 " + duration(node.offline_ago) : "离线";
}
function offlineShort(node) {
  if (!num(node.offline_ago)) return "离线";
  const sec = node.offline_ago;
  if (sec >= 86400) return "离线 " + Math.floor(sec / 86400) + " 天";
  if (sec >= 3600) return "离线 " + (sec / 3600).toFixed(1).replace(/\.0$/, "") + " 小时";
  return "离线 " + Math.max(1, Math.floor(sec / 60)) + " 分钟";
}
function locationOf(node) { return str(node.location) || "未分类"; }
/* 位置显示名：config.locationLabels 可把自由文本映射成好看的名字
   （如 home→家里、office→单位）；不配则原样显示。内部筛选仍用原始值。 */
function locationLabel(loc) {
  const labels = CFG.locationLabels && typeof CFG.locationLabels === "object" ? CFG.locationLabels : {};
  return str(labels[loc]) || loc;
}
/* 位置排序：config.locations（可选）仅定顺序，位置集合完全由设备
   实际 location 值自动收集；其余按出现顺序，「未分类」最后 */
function sortLocations(list) {
  const configured = Array.isArray(CFG.locations) ? CFG.locations.map(str).filter(Boolean) : [];
  return [...configured.filter((l) => list.includes(l)),
    ...list.filter((l) => !configured.includes(l) && l !== "未分类"),
    ...(list.includes("未分类") ? ["未分类"] : [])];
}

/* 内部统一设备模型（演示与 Beszel 真实数据都映射成这个形状）：
   { id, name, group, location, os, kernel, arch, cpu_name, cpu_cores,
     containers, temp, online, offline_ago, agent_version, remark,
     month_rx/tx, day_rx/tx, total_rx/tx,
     metrics: { cpu, load[3], mem_total, mem_used, swap_total, swap_used,
                disk_total, disk_used, net_rx, net_tx, uptime } | null } */
const monthUsed = (n) => (num(n.month_rx) || 0) + (num(n.month_tx) || 0);
const totalTraffic = (n) => (num(n.total_rx) || 0) + (num(n.total_tx) || 0);
const dayTraffic = (n) => (num(n.day_rx) || 0) + (num(n.day_tx) || 0);

/* ---------- Beszel 数据层 ----------
   Beszel 字段是压缩短键（info.cpu/mp/dp/bb/la/efs/dt…，stats.cpu/m/mu/d/du/ns/nr/b…），
   映射全部容错：字段缺失只让对应指标显示 —，不拖垮整页。
   注意：token 失效时 PocketBase 列表接口可能返回空列表而非 401，
   所以登录时先验证凭据，轮询拿到空列表且此前有数据时提示重新登录。 */
class ApiError extends Error { constructor(status, message) { super(message); this.status = status; } }
const token = () => localStorage.getItem(SHORT + ":token") || "";
async function beszelApi(path, opts) {
  let res;
  try {
    res = await fetch(BESZEL_URL + path, {
      ...opts,
      signal: AbortSignal.timeout ? AbortSignal.timeout(20000) : undefined,
      headers: { accept: "application/json", ...(token() ? { Authorization: token() } : {}), ...(opts?.headers || {}) },
    });
  } catch { throw new ApiError(0, "连不上 Beszel Hub（" + BESZEL_URL + "），检查地址与局域网连接"); }
  if (!res.ok) throw new ApiError(res.status, res.status === 400 || res.status === 401
    ? "Beszel 登录失效或凭据错误，请重新登录" : "Beszel 请求失败（HTTP " + res.status + "）");
  try { return await res.json(); }
  catch { throw new ApiError(res.status, "Beszel 返回的不是数据，检查 beszelUrl 是否正确"); }
}
async function beszelLogin(email, password) {
  /* 普通用户走 users 集合；只读账号也建在这里并把设备分享给它 */
  const data = await beszelApi("/api/collections/users/auth-with-password", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ identity: email, password }),
  });
  if (!data?.token) throw new ApiError(0, "登录成功但没拿到令牌，请检查 Beszel 版本");
  localStorage.setItem(SHORT + ":token", data.token);
  return data;
}
const GB = 1024 ** 3;
const osName = (v) => ({ 0: "Linux", 1: "macOS", 2: "Windows", 3: "FreeBSD" })[v] || str(v);
function autoGroup(sys, info, details) {
  const name = (str(sys.name) + " " + str(details?.hostname)).toLowerCase();
  if (/fnos|飞牛|ugreen|绿联|dxp|nas|synology|群晖|qnap/.test(name)) return "NAS";
  if (/openwrt|router|路由器|软路由/.test(name)) return "网络";
  if (info?.os === 2 || info?.os === 1) return "电脑";
  return "服务器";
}
function mapBeszelSystem(sys, details, latestStats, containerCount) {
  const info = (sys.info && typeof sys.info === "object") ? sys.info : {};
  const st = (latestStats?.stats && typeof latestStats.stats === "object") ? latestStats.stats : {};
  const over = (CFG.devices && CFG.devices[sys.name]) || {};
  const online = sys.status === "up";
  /* 带宽：stats.b = [sent, recv] 字节/秒；info.bb = 总带宽字节/秒（无方向拆分时均分展示） */
  let netTx = Array.isArray(st.b) ? num(st.b[0]) : null;
  let netRx = Array.isArray(st.b) ? num(st.b[1]) : null;
  if (netRx == null && num(info.bb) != null) { netRx = info.bb / 2; netTx = info.bb / 2; }
  const memTotal = num(st.m) != null ? st.m * GB : num(details?.memory) || 0;
  const memUsed = num(st.mu) != null ? st.mu * GB : (num(info.mp) != null && memTotal ? memTotal * info.mp / 100 : 0);
  const diskTotal = num(st.d) != null ? st.d * GB : 0;
  const diskUsed = num(st.du) != null ? st.du * GB : (num(info.dp) != null && diskTotal ? diskTotal * info.dp / 100 : 0);
  const metrics = online ? {
    cpu: num(info.cpu) ?? num(st.cpu) ?? 0,
    load: Array.isArray(info.la) && info.la.length === 3 ? info.la.map((v) => num(v) || 0)
      : Array.isArray(st.la) && st.la.length === 3 ? st.la.map((v) => num(v) || 0) : [0, 0, 0],
    mem_total: memTotal, mem_used: memUsed,
    swap_total: (num(st.s) || 0) * GB, swap_used: (num(st.su) || 0) * GB,
    disk_total: diskTotal, disk_used: diskUsed,
    net_rx: netRx || 0, net_tx: netTx || 0,
    uptime: num(info.u) || 0,
  } : null;
  /* 累计流量：stats.ni 网卡累计 [上行,下行,总上行,总下行] 求和；本月/今日真实接入时
     由 system_stats 速率积分推导（原型先给累计，月/日为 0 并在 README 注明口径） */
  let totalRx = 0, totalTx = 0;
  if (st.ni && typeof st.ni === "object") {
    for (const v of Object.values(st.ni)) {
      if (Array.isArray(v)) { totalTx += num(v[2]) || 0; totalRx += num(v[3]) || 0; }
    }
  }
  const updatedMs = Date.parse(sys.updated || "");
  return {
    id: sys.id, name: str(sys.name) || str(info.h) || "未命名设备",
    group: over.group || autoGroup(sys, info, details),
    /* location 优先；兼容旧版 place / room 写法（值按位置理解，建议改名为 location） */
    location: str(over.location) || str(over.place) || str(over.room) || "未分类",
    os: str(details?.os) || osName(info.os),
    kernel: str(details?.kernel) || str(info.k),
    arch: str(details?.arch) || "",
    cpu_name: str(details?.cpu) || str(info.m),
    cpu_cores: num(details?.cores) ?? num(info.c) ?? null,
    containers: containerCount,
    temp: num(info.dt),
    online,
    offline_ago: !online && Number.isFinite(updatedMs) ? Math.max(0, (Date.now() - updatedMs) / 1000) : null,
    agent_version: str(info.v),
    remark: "",
    month_rx: 0, month_tx: 0, day_rx: 0, day_tx: 0,
    total_rx: totalRx, total_tx: totalTx,
    metrics,
  };
}
async function fetchBeszelNodes() {
  const [systems, details, containers] = await Promise.all([
    beszelApi("/api/collections/systems/records?perPage=200"),
    beszelApi("/api/collections/system_details/records?perPage=200").catch(() => ({ items: [] })),
    beszelApi("/api/collections/containers/records?perPage=500").catch(() => ({ items: [] })),
  ]);
  const sysItems = Array.isArray(systems.items) ? systems.items : [];
  if (!sysItems.length && state.nodes?.length) {
    throw new ApiError(401, "Beszel 返回空设备列表，登录可能已失效，请重新登录");
  }
  const detailBy = new Map((details.items || []).map((d) => [d.system || d.id, d]));
  const contBy = new Map();
  for (const c of containers.items || []) contBy.set(c.system, (contBy.get(c.system) || 0) + 1);
  /* 每台最新一条 1m stats（拿内存/硬盘总量与带宽方向） */
  const latest = new Map();
  try {
    const stats = await beszelApi("/api/collections/system_stats/records?perPage=200&sort=-created&filter=" +
      encodeURIComponent("type='1m'"));
    for (const r of stats.items || []) if (!latest.has(r.system)) latest.set(r.system, r);
  } catch { /* 没有 stats 也能用 info 展示 */ }
  return sysItems.map((sys) => mapBeszelSystem(
    sys, detailBy.get(sys.id), latest.get(sys.id), contBy.get(sys.id) ?? null));
}
async function loadDetailHistoryBeszel(n, hours) {
  const type = hours <= 24 ? "1m" : hours <= 168 ? "20m" : "120m";
  const since = new Date(Date.now() - hours * 3600e3).toISOString().replace("T", " ");
  const filter = "system='" + n.id + "' && type='" + type + "' && created>='" + since + "'";
  const data = await beszelApi("/api/collections/system_stats/records?perPage=500&sort=created&filter=" +
    encodeURIComponent(filter));
  const rows = (data.items || []).map((r) => {
    const st = r.stats || {};
    return {
      ts: Date.parse(r.created) / 1000,
      cpu: num(st.cpu), mem_pct: num(st.mp), disk_pct: num(st.dp),
      net_rx: Array.isArray(st.b) ? num(st.b[1]) : null,
      net_tx: Array.isArray(st.b) ? num(st.b[0]) : null,
    };
  }).filter((r) => Number.isFinite(r.ts));
  return { metrics: rows };
}

/* ---------- 亮暗模式 ----------
   夜间：深空夜色 + 深色液体玻璃 + 地球夜面灯光。
   白天：全套明亮玻璃——天空蓝背景，面板/卡片/地球仪框内颜色
   相应变亮与背景融为一体，地球昼面明亮渲染。
   优先级：URL ?mode= > 手动切换记忆 > 站点设置 color_mode > 跟随系统。 */
const systemLight = matchMedia("(prefers-color-scheme: light)");
let modeChangeHook = null; /* 预留：模式切换回调 */
let modeOverride = ["light", "dark"].includes(params.get("mode")) ? params.get("mode") : null;
function applyMode() {
  const stored = localStorage.getItem(SHORT + ":mode");
  const pref = modeOverride || (["light", "dark"].includes(stored) ? stored : null)
    || (["light", "dark"].includes(state.config.color_mode) ? state.config.color_mode : "auto");
  const light = pref === "light" || (pref === "auto" && systemLight.matches);
  document.documentElement.dataset.mode = light ? "light" : "dark";
  const label = light ? "切换到夜间配色" : "切换到白天明亮主题";
  els.modeBtn.setAttribute("aria-label", label);
  els.modeBtn.title = label;
  els.modeBtn.setAttribute("aria-pressed", String(light));
  if (modeChangeHook) modeChangeHook();
}
els.modeBtn.addEventListener("click", () => {
  modeOverride = document.documentElement.dataset.mode === "light" ? "dark" : "light";
  localStorage.setItem(SHORT + ":mode", modeOverride);
  applyMode();
});
systemLight.addEventListener?.("change", applyMode);

/* ---------- 渲染：四板块 / 分组 / 卡片 ---------- */
function setConn(kind, text) {
  state.connected = kind === "ok";
  els.connText.textContent = text;
  els.connBadge.querySelector(".dot").className = "dot " + (kind === "ok" ? "dot-ok" : kind === "bad" ? "dot-bad" : "dot-wait");
}
function showError(message) {
  state.error = message || null;
  els.errorBar.hidden = !message;
  if (message) els.errorText.textContent = message;
}
/* 分组与位置筛选的共同作用域：卡片与顶部四板块都以此为准 */
function scopedNodes(nodes) {
  let out = nodes;
  if (state.group !== null) out = out.filter((n) => str(n.group) === state.group);
  if (state.location !== null) out = out.filter((n) => locationOf(n) === state.location);
  return out;
}
/* ---------- 顶部四板块：网络拓扑 / 位置分布 / 实时流量 / 设备状态 ----------
   原总览 6 框数据并入四板块：节点情况→设备状态圆环，CPU/硬盘→小仪表，
   实时速率/本月/累计流量→实时流量板块，最忙设备→拓扑角标。
   四板块与卡片共用 scopedNodes 作用域（分组/位置筛选跟随）。 */
const SVGNS = "http://www.w3.org/2000/svg";
function svgEl(tag, attrs, text) {
  const n = document.createElementNS(SVGNS, tag);
  for (const [k, v] of Object.entries(attrs || {})) n.setAttribute(k, String(v));
  if (text != null) n.textContent = String(text);
  return n;
}
const deviceRate = (n) => (n.online && n.metrics ? n.metrics.net_rx + n.metrics.net_tx : 0);
function deviceIcon(n) {
  const over = (CFG.devices && CFG.devices[n.name]) || {};
  if (str(over.icon)) return over.icon;
  const name = str(n.name).toLowerCase();
  if (/openwrt|router|路由/.test(name)) return "📡";
  if (/飞牛|fnos/.test(name)) return "🗄️";
  if (/绿联|dxp|ugreen/.test(name)) return "💾";
  if (/mac/.test(name)) return "💻";
  if (/windows|台式/.test(name)) return "🖥️";
  if (/debian|linux|服务器|server/.test(name)) return "🐧";
  if (/笔记本|laptop|notebook/.test(name)) return "💤";
  return ({ "NAS": "🗄️", "电脑": "🖥️", "服务器": "🐧", "网络": "📡" })[str(n.group)] || "📦";
}

function computeStats(nodes) {
  const online = nodes.filter((n) => n.online && n.metrics);
  const rx = online.reduce((s, n) => s + n.metrics.net_rx, 0);
  const tx = online.reduce((s, n) => s + n.metrics.net_tx, 0);
  const avgCpu = online.length ? online.reduce((s, n) => s + n.metrics.cpu, 0) / online.length : null;
  const memPcts = online.map((n) => pct(n.metrics.mem_used, n.metrics.mem_total)).filter((v) => v != null);
  const avgMem = memPcts.length ? memPcts.reduce((a, b) => a + b, 0) / memPcts.length : null;
  const diskNodes = online.filter((n) => n.metrics.disk_total > 0);
  const diskUsed = diskNodes.reduce((s, n) => s + n.metrics.disk_used, 0);
  const diskTotal = diskNodes.reduce((s, n) => s + n.metrics.disk_total, 0);
  const temps = online.map((n) => num(n.temp)).filter((v) => v != null);
  return {
    nodes, online, rx, tx, avgCpu, avgMem, diskUsed, diskTotal,
    diskPct: pct(diskUsed, diskTotal),
    maxTemp: temps.length ? Math.max(...temps) : null,
    busiestCpu: online.slice().sort((a, b) => b.metrics.cpu - a.metrics.cpu)[0] || null,
    month: nodes.reduce((s, n) => s + monthUsed(n), 0),
    day: nodes.reduce((s, n) => s + dayTraffic(n), 0),
    total: nodes.reduce((s, n) => s + totalTraffic(n), 0),
    onlineCount: nodes.filter((n) => n.online).length,
    offline: nodes.filter((n) => !n.online),
  };
}
/* 流量历史：每采样存各设备速率，波形按当前筛选范围求和（最近 60 个采样） */
const trafficHistory = [];
function pushTrafficSample() {
  if (!state.nodes) return;
  const rates = {};
  for (const n of state.nodes) rates[n.id] = n.online && n.metrics ? [n.metrics.net_rx, n.metrics.net_tx] : [0, 0];
  trafficHistory.push({ t: Date.now(), rates });
  if (trafficHistory.length > 60) trafficHistory.shift();
}
function clickableNode(g, n, label) {
  g.setAttribute("class", "panel-node");
  g.setAttribute("tabindex", "0");
  g.setAttribute("role", "button");
  g.setAttribute("aria-label", label || ("查看设备 " + str(n.name) + " 详情"));
  g.append(svgEl("title", {}, str(n.name) + (n.online && n.metrics
    ? " · ↓ " + rate(n.metrics.net_rx) + " ↑ " + rate(n.metrics.net_tx) + " · CPU " + fmtPct(n.metrics.cpu)
    : " · " + offlineLabel(n))));
  g.addEventListener("click", () => openDetail(n.id));
  g.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); openDetail(n.id); } });
  return g;
}
function shortName(name, max) {
  name = str(name);
  return name.length > max ? name.slice(0, max - 1) + "…" : name;
}

function renderTopology(st) {
  const nodes = st.nodes;
  const center = nodes.find((n) => CFG.centerDevice && str(n.name) === String(CFG.centerDevice))
    || nodes.find((n) => str(n.group) === "网络")
    || nodes.find((n) => n.online) || nodes[0];
  const others = nodes.filter((n) => n !== center);
  const busiest = others.filter((n) => n.online).sort((a, b) => deviceRate(b) - deviceRate(a))[0]
    || (center && center.online ? center : null);
  els.topoTag.textContent = busiest ? "最忙 · " + shortName(busiest.name, 10) : "暂无在线设备";
  els.topoFoot.replaceChildren(
    (() => { const s = el("span"); s.append(el("b", "", st.onlineCount), document.createTextNode(" 在线 · "), el("b", "", st.offline.length), document.createTextNode(" 离线")); return s; })(),
    el("span", "", "点击设备看详情"),
  );
  const W = 300, H = 272, cx = W / 2, cy = 128;
  const svg = svgEl("svg", { viewBox: `0 0 ${W} ${H}`, class: "panel-svg", role: "img",
    "aria-label": "网络拓扑：中心设备 " + (center ? str(center.name) : "无") + "，共 " + nodes.length + " 台，在线 " + st.onlineCount + " 台" });
  const defs = svgEl("defs");
  const grad = svgEl("radialGradient", { id: "topoGlow" });
  grad.append(svgEl("stop", { offset: "0%", "stop-color": "var(--accent)", "stop-opacity": ".30" }),
    svgEl("stop", { offset: "100%", "stop-color": "var(--accent)", "stop-opacity": "0" }));
  defs.append(grad);
  svg.append(defs, svgEl("circle", { cx, cy, r: 104, fill: "url(#topoGlow)" }),
    svgEl("circle", { cx, cy, r: 80, class: "topo-ring" }),
    svgEl("circle", { cx, cy, r: 116, class: "topo-ring faint" }));
  if (!center) { els.topoStage.replaceChildren(svg); return; }
  const maxRate = Math.max(1, ...others.map(deviceRate));
  const rNode = others.length <= 6 ? 18 : others.length <= 10 ? 15 : 12;
  const pts = others.map((n, i) => {
    const ang = -Math.PI / 2 + (i / Math.max(1, others.length)) * Math.PI * 2;
    return { n, x: cx + Math.cos(ang) * 110, y: cy + Math.sin(ang) * 90 };
  });
  for (const p of pts) {
    const ratio = Math.sqrt(deviceRate(p.n) / maxRate);
    svg.append(svgEl("line", { x1: cx, y1: cy, x2: p.x.toFixed(1), y2: p.y.toFixed(1),
      class: "topo-line" + (p.n.online ? "" : " is-off"),
      "stroke-width": (1.2 + 3.8 * ratio).toFixed(2),
      "stroke-opacity": p.n.online ? (0.28 + 0.62 * ratio).toFixed(2) : 0.35 }));
    if (p.n.online) svg.append(svgEl("line", { x1: cx, y1: cy, x2: p.x.toFixed(1), y2: p.y.toFixed(1),
      class: "topo-flow", "stroke-opacity": (0.35 + 0.6 * ratio).toFixed(2) }));
  }
  const drawNode = (n, x, y, r, isCenter) => {
    const g = clickableNode(svgEl("g"), n);
    g.append(svgEl("circle", { cx: x, cy: y, r: r + 6, class: "node-halo" + (n.online ? "" : " is-off") }),
      svgEl("circle", { cx: x, cy: y, r, class: "node-disc" + (isCenter ? " is-center" : "") + (n.online ? "" : " is-off") }),
      svgEl("text", { x, y: y + r * 0.36, class: "node-icon" + (n.online ? "" : " is-off"), "font-size": Math.round(r * 0.92) }, deviceIcon(n)),
      svgEl("text", { x, y: y + r + 17, class: "node-name" + (n.online ? "" : " is-off"),
        "text-anchor": isCenter ? "middle" : x < 72 ? "start" : x > 228 ? "end" : "middle" },
        shortName(n.name, isCenter ? 14 : 9)),
      svgEl("text", { x, y: y + r + 31, class: "node-sub",
        "text-anchor": isCenter ? "middle" : x < 72 ? "start" : x > 228 ? "end" : "middle" },
        n.online && n.metrics ? "↓ " + rate(n.metrics.net_rx) : offlineShort(n)));
    return g;
  };
  for (const p of pts) svg.append(drawNode(p.n, p.x, p.y, rNode, false));
  svg.append(drawNode(center, cx, cy, 24, true));
  els.topoStage.replaceChildren(svg);
}

function renderLocations(st) {
  /* 位置分区全自定义：分区从设备实际 location 值自动收集生成，
     有什么位置显示什么；config.locations 可选、仅用于排序；
     只有一个位置时单区铺满，未标 location 的设备落「未分类」区。 */
  const present = [...new Set(st.nodes.map(locationOf))];
  const locations = sortLocations(present);
  if (!locations.length) locations.push("未分类");
  els.locTag.textContent = locations.length + " 个位置";
  const offLocs = [...new Set(st.offline.map(locationOf))];
  els.locFoot.replaceChildren(
    el("span", "", "设备按位置分布"),
    el("span", "", st.offline.length ? offLocs.map(locationLabel).join("、") + " " + st.offline.length + " 台离线" : "全部在线"),
  );
  const W = 300, H = 272, gap = 6;
  const cols = locations.length === 1 ? 1 : locations.length <= 4 ? 2 : 3;
  const rows = Math.ceil(locations.length / cols);
  const cw = (W - gap * (cols + 1)) / cols, ch = (H - gap * (rows + 1)) / rows;
  const svg = svgEl("svg", { viewBox: `0 0 ${W} ${H}`, class: "panel-svg", role: "img",
    "aria-label": "位置分布：共 " + locations.length + " 个位置" });
  /* 3 个位置时首个（通常家里，设备最多）横跨整行，避免留空格 */
  const spanFirst = locations.length === 3;
  const cells = locations.map((loc, i) => {
    if (spanFirst) {
      if (i === 0) return { loc, x: gap, y: gap, w: W - gap * 2, h: ch };
      return { loc, x: gap + (i - 1) * (cw + gap), y: gap + ch + gap, w: cw, h: ch };
    }
    return { loc, x: gap + (i % cols) * (cw + gap), y: gap + Math.floor(i / cols) * (ch + gap), w: cw, h: ch };
  });
  for (const { loc, x, y, w, h } of cells) {
    const devs = st.nodes.filter((n) => locationOf(n) === loc);
    svg.append(svgEl("rect", { x, y, width: w, height: h, rx: 12, class: "loc-box" }),
      svgEl("text", { x: x + 11, y: y + 21, class: "loc-name" }, locationLabel(loc)),
      svgEl("text", { x: x + w - 11, y: y + 21, class: "node-sub loc-count" },
        devs.filter((n) => n.online).length + "/" + devs.length + " 在线"));
    const twoCol = devs.length > 3 && w > 180;
    const availH = h - 30;
    const rowH = Math.min(38, availH / Math.max(1, Math.ceil(devs.length / (twoCol ? 2 : 1))));
    devs.forEach((n, j) => {
      const col = twoCol ? j % 2 : 0, row = twoCol ? Math.floor(j / 2) : j;
      const dx = x + 24 + col * (w / 2), dy = y + 30 + rowH * row + rowH / 2;
      const g = clickableNode(svgEl("g"), n);
      g.append(svgEl("circle", { cx: dx, cy: dy, r: 14, class: "node-disc" + (n.online ? "" : " is-off") }),
        svgEl("text", { x: dx, y: dy + 5.5, class: "node-icon" + (n.online ? "" : " is-off"), "font-size": 13 }, deviceIcon(n)),
        svgEl("circle", { cx: dx + 11, cy: dy - 11, r: 3.6, class: n.online ? "dot-on" : "dot-off" }),
        svgEl("text", { x: dx + 20, y: dy - 1, class: "loc-dev" + (n.online ? "" : " is-off") },
          shortName(n.name, twoCol ? 8 : w < 110 ? 5 : 11)));
      if (!twoCol && w >= 110) g.append(svgEl("text", { x: dx + 20, y: dy + 13, class: "node-sub loc-sub" },
        n.online && n.metrics ? "CPU " + fmtPct(n.metrics.cpu) : offlineShort(n)));
      svg.append(g);
    });
  }
  els.locStage.replaceChildren(svg);
}
function renderTraffic(st) {
  const spanMin = trafficHistory.length > 1
    ? Math.max(1, Math.round((trafficHistory[trafficHistory.length - 1].t - trafficHistory[0].t) / 60000)) : 0;
  els.trafficTag.textContent = spanMin ? "近 " + spanMin + " 分钟" : "实时";
  const ids = new Set(st.nodes.map((n) => n.id));
  const series = trafficHistory.map((s) => {
    let rx = 0, tx = 0;
    for (const id of ids) { const r = s.rates[id]; if (r) { rx += r[0]; tx += r[1]; } }
    return [rx, tx];
  });
  if (series.length < 2) series.push([st.rx, st.tx], [st.rx, st.tx]);
  const max = Math.max(1, ...series.flat()) * 1.15;
  const W = 292, H = 104;
  const path = (idx) => series.map((v, i) =>
    (i ? "L" : "M") + (i / (series.length - 1) * W).toFixed(1) + " " + (H - 6 - v[idx] / max * (H - 16)).toFixed(1)).join(" ");
  const svg = svgEl("svg", { viewBox: `0 0 ${W} ${H}`, class: "traffic-svg", preserveAspectRatio: "none",
    role: "img", "aria-label": "全家实时流量波形：下行 " + rate(st.rx) + "，上行 " + rate(st.tx) });
  for (const y of [24, 52, 80]) svg.append(svgEl("line", { x1: 0, y1: y, x2: W, y2: y, class: "traffic-grid" }));
  svg.append(svgEl("path", { d: path(0) + ` L${W} ${H} L0 ${H} Z`, class: "wave-down-fill" }),
    svgEl("path", { d: path(0), class: "wave-down" }),
    svgEl("path", { d: path(1) + ` L${W} ${H} L0 ${H} Z`, class: "wave-up-fill" }),
    svgEl("path", { d: path(1), class: "wave-up" }));
  const rateBox = (dir, arrow, val) => {
    const d = el("div", "panel-rate " + dir);
    const small = el("small");
    small.append(el("span", "arr", arrow), document.createTextNode(dir === "down" ? " 下行" : " 上行"));
    const m = /^(.*?)\s((?:KB|MB|GB|TB|PB|B)\/s)$/.exec(rate(val));
    d.append(small, document.createTextNode(m ? m[1] + " " : rate(val)));
    if (m) d.append(el("span", "unit", m[2]));
    return d;
  };
  const rates = el("div", "panel-rates");
  rates.append(rateBox("down", "↓", st.rx), rateBox("up", "↑", st.tx));
  const top = st.online.slice().sort((a, b) => deviceRate(b) - deviceRate(a)).slice(0, 3);
  const topBox = el("div", "top3");
  topBox.append(el("div", "t", "流量排行"));
  const topMax = Math.max(1, ...top.map(deviceRate));
  top.forEach((n, i) => {
    const row = el("div", "trow");
    row.append(el("span", "", i + 1), el("span", "nm", str(n.name)), el("b", "", rate(deviceRate(n))));
    const bar = el("div", "bar top-bar");
    const fill = el("i"); fill.style.width = (deviceRate(n) / topMax * 100) + "%";
    bar.append(fill);
    topBox.append(row, bar);
  });
  if (!top.length) topBox.append(el("div", "trow", "暂无在线设备"));
  els.trafficStage.replaceChildren(rates, svg, topBox);
  const footL = el("span");
  footL.append(document.createTextNode("本月 "), el("b", "", bytes(st.month)),
    document.createTextNode(" · 今日 " + bytes(st.day)));
  const footR = el("span");
  footR.append(document.createTextNode("累计 "), el("b", "", bytes(st.total)));
  els.trafficFoot.replaceChildren(footL, footR);
}

function gaugeSvg(pctVal, valueText, name, color) {
  const r = 30, c = 2 * Math.PI * r;
  const svg = svgEl("svg", { viewBox: "0 0 84 118", class: "gauge-svg", role: "img", "aria-label": name + " " + valueText });
  svg.append(svgEl("circle", { cx: 42, cy: 42, r, class: "gauge-track" }),
    svgEl("circle", { cx: 42, cy: 42, r, class: "gauge-arc", stroke: color,
      "stroke-dasharray": c.toFixed(1),
      "stroke-dashoffset": (c * (1 - clamp(pctVal || 0, 0, 100) / 100)).toFixed(1),
      transform: "rotate(-90 42 42)" }),
    svgEl("text", { x: 42, y: 47, class: "gauge-val" }, valueText),
    svgEl("text", { x: 42, y: 94, class: "gauge-name" }, name));
  return svg;
}
function renderStatus(st) {
  els.statusTag.textContent = "健康总览";
  const total = st.nodes.length;
  const R = 62, C = 2 * Math.PI * R;
  const ring = svgEl("svg", { viewBox: "0 0 148 220", class: "ring-svg", role: "img",
    "aria-label": "设备状态：" + st.onlineCount + " / " + total + " 台在线" });
  const defs = svgEl("defs");
  const grad = svgEl("linearGradient", { id: "statusGrad" });
  grad.append(svgEl("stop", { offset: "0%", "stop-color": "var(--accent)" }),
    svgEl("stop", { offset: "100%", "stop-color": "var(--accent2)" }));
  defs.append(grad);
  ring.append(defs,
    svgEl("circle", { cx: 74, cy: 86, r: R, class: "ring-track" }),
    svgEl("circle", { cx: 74, cy: 86, r: R, class: "ring-arc", stroke: "url(#statusGrad)",
      "stroke-dasharray": C.toFixed(1),
      "stroke-dashoffset": (C * (1 - (total ? st.onlineCount / total : 0))).toFixed(1),
      transform: "rotate(-90 74 86)" }),
    svgEl("text", { x: 74, y: 88, class: "ring-val" }, st.onlineCount + "/" + total),
    svgEl("text", { x: 74, y: 112, class: "ring-label" }, "设备在线"));
  if (st.offline.length) {
    const first = st.offline[0];
    ring.append(svgEl("text", { x: 74, y: 182, class: "ring-warn" },
        "● " + shortName(first.name, 5) + " " + offlineShort(first) + (st.offline.length > 1 ? " 等" : "")),
      svgEl("text", { x: 74, y: 202, class: "ring-sub" }, "共 " + st.offline.length + " 台离线"));
  } else {
    ring.append(svgEl("text", { x: 74, y: 182, class: "ring-ok" }, "● 全部运行正常"),
      svgEl("text", { x: 74, y: 202, class: "ring-sub" }, "无离线设备"));
  }
  const gauges = el("div", "gauges");
  gauges.append(
    gaugeSvg(st.avgCpu, fmtPct(st.avgCpu), "CPU 使用率", "var(--accent)"),
    gaugeSvg(st.diskPct, fmtPct(st.diskPct), "硬盘容量", "var(--accent3)"),
    gaugeSvg(st.avgMem, fmtPct(st.avgMem), "平均内存", "var(--accent2)"),
    gaugeSvg(st.maxTemp, st.maxTemp == null ? "—" : Math.round(st.maxTemp) + "°C", "最高温度", "var(--warn)"),
  );
  const dash = el("div", "dash");
  dash.append(ring, gauges);
  els.statusStage.replaceChildren(dash);
  const footL = el("span");
  footL.append(document.createTextNode("最高 CPU "),
    el("b", "", st.busiestCpu ? fmtPct(st.busiestCpu.metrics.cpu) + " · " + shortName(st.busiestCpu.name, 7) : "—"));
  const footR = el("span");
  footR.append(document.createTextNode("硬盘 "),
    el("b", "", st.diskTotal > 0 ? bytes(st.diskUsed).replace(" ", "") + "/" + bytes(st.diskTotal) : "—"));
  els.statusFoot.replaceChildren(footL, footR);
}
function renderPanels() {
  const show = !!state.nodes;
  els.panels.hidden = !show;
  if (!show) return;
  const st = computeStats(scopedNodes(state.nodes));
  renderTopology(st);
  renderLocations(st);
  renderTraffic(st);
  renderStatus(st);
}
function renderFilters() {
  const nodes = state.nodes || [];
  /* 左：设备分组（config 映射或按系统类型自动归类），与右侧位置无关 */
  const groups = [...new Set(nodes.map((n) => str(n.group)).filter(Boolean))];
  const hasUngrouped = nodes.some((n) => !str(n.group));
  els.groups.hidden = groups.length === 0;
  if (!groups.length) state.group = null;
  else {
    const items = [{ value: null, label: "全部" }, ...groups.map((g) => ({ value: g, label: g }))];
    if (hasUngrouped) items.push({ value: "", label: "未分组" });
    if (!items.some((i) => i.value === state.group)) state.group = null;
    els.groups.replaceChildren(...items.map((i) => {
      const b = el("button", "chip" + (state.group === i.value ? " is-on" : ""), i.label);
      b.type = "button";
      b.setAttribute("aria-pressed", String(state.group === i.value));
      b.addEventListener("click", () => { state.group = i.value; render(); });
      return b;
    }));
  }
  /* 右：位置自动分类（靠右对齐）。分类从设备实际 location 值自动
     收集，有设备的位置才显示并带台数；点选过滤、再点取消。
     只有一个位置时（如临时全在家里）筛选无意义，整组 chips 隐藏，
     位置信息由「位置分布」面板单区呈现，避免「全部位置/家里」冗余。 */
  const locs = sortLocations([...new Set(nodes.map(locationOf))]);
  const counts = new Map(locs.map((l) => [l, nodes.filter((n) => locationOf(n) === l).length]));
  els.locations.hidden = locs.length <= 1;
  if (locs.length <= 1 || (state.location !== null && !locs.includes(state.location))) state.location = null;
  if (locs.length > 1) {
    const items = [{ value: null, label: "全部位置", count: nodes.length },
      ...locs.map((l) => ({ value: l, label: locationLabel(l), count: counts.get(l) }))];
    els.locations.replaceChildren(...items.map((i) => {
      const on = state.location === i.value;
      const b = el("button", "chip location-chip" + (on ? " is-on" : ""));
      b.type = "button";
      b.dataset.location = i.value || "all";
      b.setAttribute("aria-pressed", String(on));
      b.setAttribute("aria-label", i.value ? "筛选" + i.label + "设备，共 " + i.count + " 台" : "显示全部位置设备，共 " + i.count + " 台");
      const mark = el("span", "geo-mark");
      mark.setAttribute("aria-hidden", "true");
      b.append(mark, el("span", "", i.label), el("span", "chip-count", i.count));
      b.addEventListener("click", () => { state.location = on && i.value !== null ? null : i.value; render(); });
      return b;
    }));
  }
  els.filterRow.hidden = els.groups.hidden && els.locations.hidden;
}
function visibleNodes() {
  let nodes = scopedNodes(state.nodes || []);
  if (state.status === "online") nodes = nodes.filter((n) => n.online);
  if (state.status === "offline") nodes = nodes.filter((n) => !n.online);
  const q = state.search.trim().toLowerCase();
  if (q) nodes = nodes.filter((n) => [n.name, n.group, locationOf(n), locationLabel(locationOf(n)), n.os, n.arch, n.cpu_name, n.remark]
    .map(str).join(" ").toLowerCase().includes(q));
  const m = (n) => n.metrics;
  const by = {
    name: (a, b) => str(a.name).localeCompare(str(b.name), "zh-CN"),
    cpu: (a, b) => (m(b)?.cpu ?? -1) - (m(a)?.cpu ?? -1),
    mem: (a, b) => (pct(m(b)?.mem_used, m(b)?.mem_total) ?? -1) - (pct(m(a)?.mem_used, m(a)?.mem_total) ?? -1),
    disk: (a, b) => (pct(m(b)?.disk_used, m(b)?.disk_total) ?? -1) - (pct(m(a)?.disk_used, m(a)?.disk_total) ?? -1),
    traffic: (a, b) => monthUsed(b) - monthUsed(a),
    rate: (a, b) => ((m(b)?.net_rx || 0) + (m(b)?.net_tx || 0)) - ((m(a)?.net_rx || 0) + (m(a)?.net_tx || 0)),
  };
  if (by[state.sort]) nodes = nodes.slice().sort(by[state.sort]);
  return nodes;
}
function meter(label, percent, valueText) {
  const row = el("div", "meter");
  const bar = el("div", "bar");
  bar.setAttribute("role", "progressbar");
  bar.setAttribute("aria-label", label + "占用");
  if (percent != null) { bar.setAttribute("aria-valuenow", String(Math.round(clamp(percent, 0, 100)))); bar.setAttribute("aria-valuemin", "0"); bar.setAttribute("aria-valuemax", "100"); }
  const fill = el("i", percent != null && percent >= 90 ? "hot" : "");
  fill.style.width = (percent == null ? 0 : clamp(percent, 0, 100)) + "%";
  bar.append(fill);
  row.append(el("span", "mk", label), bar, el("span", "mv", valueText));
  return row;
}
function kv(k, v) {
  const d = el("div", "kv");
  d.append(el("span", "k", k), el("span", "v", v));
  return d;
}
function nodeCard(n) {
  const card = el("button", "card glass" + (n.online ? "" : " is-offline"));
  card.type = "button";
  card.dataset.nodeId = String(n.id);
  card.setAttribute("aria-label", "查看设备 " + str(n.name) + " 详情");
  const m = n.metrics;
  const top = el("div", "card-top");
  top.append(el("span", "status-dot " + (n.online ? "on" : "off")));
  const titleBox = el("div");
  titleBox.append(el("div", "card-name", str(n.name) || "未命名设备"));
  const sub = [locationLabel(locationOf(n)), str(n.group), [str(n.os), str(n.arch)].filter(Boolean).join(" · ")].filter(Boolean).join("  ·  ");
  if (sub) titleBox.append(el("div", "card-sub", sub));
  top.append(titleBox, el("span", "badge " + (n.online ? "badge-on" : "badge-off"), n.online ? (m ? "在线" : "连接中") : "离线"));
  card.append(top);
  if (str(n.remark)) card.append(el("div", "remark", n.remark));

  const meters = el("div", "meters");
  if (m) {
    meters.append(
      meter("CPU", m.cpu, fmtPct(m.cpu)),
      meter("内存", pct(m.mem_used, m.mem_total), fmtPct(pct(m.mem_used, m.mem_total)) + " · " + bytes(m.mem_used) + "/" + bytes(m.mem_total)),
      meter("磁盘", pct(m.disk_used, m.disk_total), fmtPct(pct(m.disk_used, m.disk_total)) + " · " + bytes(m.disk_used) + "/" + bytes(m.disk_total)),
    );
  } else {
    meters.append(meter("CPU", null, "—"), meter("内存", null, "—"), meter("磁盘", null, "—"));
  }
  card.append(meters);

  const grid = el("div", "kv-grid");
  if (m) {
    grid.append(
      kv("下行", "↓ " + rate(m.net_rx)), kv("上行", "↑ " + rate(m.net_tx)),
      kv("负载", m.load.map((v) => v.toFixed(2)).join(" / ")), kv("运行", duration(m.uptime)),
      kv("容器", num(n.containers) != null ? n.containers + " 个" : "—"),
      kv("温度", num(n.temp) != null ? Math.round(n.temp) + " °C" : "—"),
    );
  } else {
    grid.append(kv("状态", n.online ? "等待首次上报" : offlineLabel(n)), kv("累计流量", bytes(totalTraffic(n))));
  }
  card.append(grid);

  const foot = el("div", "card-foot");
  const cpuInfo = [str(n.cpu_name).replace(/\((R|TM)\)/gi, "").trim(), num(n.cpu_cores) ? n.cpu_cores + " 核" : ""].filter(Boolean).join(" · ");
  if (cpuInfo) foot.append(el("span", "", cpuInfo));
  if (!n.online) foot.append(el("span", "bad-text", offlineLabel(n)));
  if (foot.childNodes.length) card.append(foot);
  card.addEventListener("click", () => openDetail(n.id));
  return card;
}
function render() {
  applyMode();
  document.documentElement.dataset.accent = ["aurora","emerald","violet","amber","rose"].includes(state.config.accent) ? state.config.accent : "aurora";
  const site = str(CFG.siteName) || "My World · 家";
  els.siteName.textContent = site;
  document.title = site;
  els.siteSub.textContent = DEMO ? "演示模式" : (str(CFG.siteSub) || "Beszel 家庭设备");
  els.demoBanner.hidden = !DEMO;
  els.notice.hidden = !str(state.config.notice).trim();
  if (!els.notice.hidden) els.notice.textContent = state.config.notice;
  els.footerText.textContent = str(state.config.footer);
  els.footerText.hidden = !str(state.config.footer);

  renderFilters();
  renderPanels();
  if (!state.nodes) {
    els.resultMeta.textContent = state.error ? "" : "正在加载设备…";
    els.empty.hidden = true;
    return;
  }
  const nodes = visibleNodes();
  const focusedId = document.activeElement?.dataset?.nodeId;
  els.grid.replaceChildren(...nodes.map(nodeCard));
  if (focusedId) els.grid.querySelector('[data-node-id="' + CSS.escape(focusedId) + '"]')?.focus({ preventScroll: true });
  els.resultMeta.textContent = "共 " + state.nodes.length + " 台 · 当前显示 " + nodes.length + " 台"
    + (state.group === null ? "" : " · 分组「" + (state.group || "未分组") + "」")
    + (state.location === null ? "" : " · 位置「" + locationLabel(state.location) + "」");
  els.empty.hidden = nodes.length > 0;
  if (!nodes.length) {
    if (!state.nodes.length) { els.emptyTitle.textContent = "暂无设备"; els.emptyText.textContent = "Beszel 里还没有设备，或当前账号没有被分享任何设备。在 Beszel 后台添加 Agent 后，这里会自动出现。"; }
    else { els.emptyTitle.textContent = "没有符合条件的设备"; els.emptyText.textContent = "换个关键词，或清除状态 / 分组 / 位置筛选再试。"; }
  }
}

/* ---------- 详情与 Canvas 曲线 ---------- */
/* 白天浅底上曲线色加深，保证对比度 */
const palette = () => document.documentElement.dataset.mode === "light"
  ? ["#0284c7", "#c026d3", "#059669", "#d97706", "#6366f1", "#e11d48"]
  : ["#22d3ee", "#e879f9", "#34d399", "#fbbf24", "#818cf8", "#fb7185"];
function historyWindows() {
  return [1, 6, 24, 168, 720].map((hours) => ({
    hours, label: hours < 24 ? hours + " 小时" : (hours / 24) + " 天",
  }));
}
function drawChart(canvas, series, yFmt, fixedMax) {
  const dpr = Math.min(devicePixelRatio || 1, 2);
  const w = canvas.clientWidth, h = canvas.clientHeight;
  if (!w || !h) return;
  canvas.width = w * dpr; canvas.height = h * dpr;
  const ctx = canvas.getContext("2d");
  ctx.scale(dpr, dpr);
  const muted = getComputedStyle(document.documentElement).getPropertyValue("--muted").trim() || "#888";
  const padL = 58, padR = 10, padT = 10, padB = 24;
  const iw = w - padL - padR, ih = h - padT - padB;
  const all = series.flatMap((s) => s.points);
  const xs = all.map((p) => p.x), ys = all.map((p) => p.y).filter((v) => num(v) != null);
  ctx.font = "11px " + getComputedStyle(document.body).fontFamily;
  if (!xs.length || !ys.length) {
    ctx.fillStyle = muted; ctx.textAlign = "center";
    ctx.fillText("这段时间没有数据", w / 2, h / 2);
    return;
  }
  const x0 = Math.min(...xs), x1 = Math.max(...xs) === x0 ? x0 + 1 : Math.max(...xs);
  let yMax = fixedMax || Math.max(...ys) * 1.15 || 1;
  if (!fixedMax && yMax <= 0) yMax = 1;
  ctx.strokeStyle = "rgba(140,150,190,.28)"; ctx.fillStyle = muted; ctx.lineWidth = 1;
  for (let i = 0; i <= 4; i++) {
    const y = padT + ih - ih * i / 4;
    ctx.beginPath(); ctx.moveTo(padL, y); ctx.lineTo(w - padR, y); ctx.stroke();
    ctx.textAlign = "right"; ctx.fillText(yFmt(yMax * i / 4), padL - 7, y + 4);
  }
  ctx.textAlign = "center";
  const fmtT = (t) => {
    const d = new Date(t);
    return x1 - x0 > 36 * 3600e3
      ? (d.getMonth() + 1) + "/" + d.getDate()
      : String(d.getHours()).padStart(2, "0") + ":" + String(d.getMinutes()).padStart(2, "0");
  };
  for (let i = 0; i <= 3; i++) {
    const t = x0 + (x1 - x0) * i / 3;
    ctx.fillText(fmtT(t), padL + iw * i / 3, h - 7);
  }
  for (const s of series) {
    ctx.strokeStyle = s.color; ctx.lineWidth = 1.8; ctx.lineJoin = "round";
    ctx.beginPath();
    let pen = false;
    for (const p of s.points) {
      if (num(p.y) == null) { pen = false; continue; }
      const x = padL + (p.x - x0) / (x1 - x0) * iw;
      const y = padT + ih - clamp(p.y / yMax, 0, 1) * ih;
      if (!pen) { ctx.moveTo(x, y); pen = true; } else ctx.lineTo(x, y);
    }
    ctx.stroke();
    /* 面积填充（仅第一条，避免糊成一团） */
    if (s === series[0] && series.length <= 2) {
      ctx.lineTo(padL + iw, padT + ih); ctx.lineTo(padL, padT + ih); ctx.closePath();
      ctx.fillStyle = s.color + "22"; ctx.fill();
    }
  }
}
function chartBox(title, series, yFmt, fixedMax, note) {
  const box = el("div", "chart-box");
  box.append(el("h3", "", title));
  const legend = el("div", "chart-legend");
  for (const s of series) {
    const item = el("span");
    const sw = el("span", "sw"); sw.style.background = s.color;
    item.append(sw, document.createTextNode(s.name + (s.suffix ? " · " + s.suffix : "")));
    legend.append(item);
  }
  box.append(legend);
  const canvas = el("canvas");
  canvas.setAttribute("role", "img");
  canvas.setAttribute("aria-label", title + "历史曲线：" + series.map((s) => s.name).join("、"));
  box.append(canvas);
  if (note) box.append(el("p", "chart-note", note));
  requestAnimationFrame(() => drawChart(canvas, series, yFmt, fixedMax));
  return box;
}
function detailCells(n) {
  const m = n.metrics;
  const cells = [];
  const add = (k, v) => { if (v !== "" && v != null) cells.push([k, v]); };
  add("状态", n.online ? (m ? "在线" : "已连接，等待上报") : offlineLabel(n));
  add("位置", locationLabel(locationOf(n)));
  add("分组", str(n.group));
  add("系统", [str(n.os), str(n.arch)].filter(Boolean).join(" · "));
  add("内核", str(n.kernel));
  add("CPU", [str(n.cpu_name), num(n.cpu_cores) ? n.cpu_cores + " 核" : ""].filter(Boolean).join(" · "));
  if (m) {
    add("CPU 占用", fmtPct(m.cpu));
    add("负载 1/5/15 分", m.load.map((v) => v.toFixed(2)).join(" / "));
    add("内存", bytes(m.mem_used) + " / " + bytes(m.mem_total) + "（" + fmtPct(pct(m.mem_used, m.mem_total)) + "）");
    if (m.swap_total > 0) add("Swap", bytes(m.swap_used) + " / " + bytes(m.swap_total));
    add("磁盘", bytes(m.disk_used) + " / " + bytes(m.disk_total) + "（" + fmtPct(pct(m.disk_used, m.disk_total)) + "）");
    add("实时速率", "↓ " + rate(m.net_rx) + "  ↑ " + rate(m.net_tx));
    if (num(n.containers) != null) add("Docker 容器", n.containers + " 个");
    if (num(n.temp) != null) add("温度", Math.round(n.temp) + " °C");
    add("运行时间", duration(m.uptime));
  }
  add("今日流量", bytes(dayTraffic(n)));
  add("本月流量", bytes(monthUsed(n)));
  add("累计流量", bytes(totalTraffic(n)));
  add("Agent 版本", str(n.agent_version));
  add("备注", str(n.remark));
  const grid = el("div", "detail-grid");
  for (const [k, v] of cells) {
    const c = el("div", "dcell");
    c.append(el("div", "k", k), el("div", "v", v));
    grid.append(c);
  }
  return grid;
}
async function loadDetailHistory(n) {
  const body = els.detailBody;
  const old = body.querySelector(".history");
  if (old) old.remove();
  const wrap = el("div", "history");
  wrap.append(el("p", "chart-note", "正在加载历史曲线…"));
  body.append(wrap);
  try {
    const hours = state.detailHours;
    const h = DEMO ? demoHistory(n, hours) : await loadDetailHistoryBeszel(n, hours);
    if (state.detailId !== n.id || !els.detail.open) return;
    wrap.replaceChildren();
    const rows = Array.isArray(h.metrics) ? h.metrics : [];
    wrap.append(
      chartBox("CPU 与内存", [
        { name: "CPU", color: palette()[0], points: rows.map((r) => ({ x: r.ts * 1000, y: num(r.cpu) })) },
        { name: "内存", color: palette()[1], points: rows.map((r) => ({ x: r.ts * 1000, y: num(r.mem_pct) })) },
        { name: "磁盘", color: palette()[2], points: rows.map((r) => ({ x: r.ts * 1000, y: num(r.disk_pct) })) },
      ], (v) => Math.round(v) + "%", 100),
      chartBox("网络速率", [
        { name: "下行", color: palette()[0], points: rows.map((r) => ({ x: r.ts * 1000, y: num(r.net_rx) })) },
        { name: "上行", color: palette()[3], points: rows.map((r) => ({ x: r.ts * 1000, y: num(r.net_tx) })) },
      ], (v) => bytes(v) + "/s"),
    );
    if (DEMO) wrap.append(el("p", "chart-note", "演示数据：以上曲线由本地模拟生成。"));
  } catch (e) {
    if (state.detailId !== n.id) return;
    wrap.replaceChildren(el("p", "chart-note", "历史曲线加载失败：" + (e.message || e)));
  }
}
function openDetail(id) {
  const n = (state.nodes || []).find((x) => String(x.id) === String(id));
  if (!n) return;
  state.detailId = n.id;
  els.detailTitle.textContent = str(n.name) || "设备详情";
  els.detailSub.textContent = [locationLabel(locationOf(n)), str(n.group), n.online ? "在线" : offlineLabel(n)].filter(Boolean).join("  ·  ");
  els.detailBody.replaceChildren(detailCells(n));
  const range = el("div", "range-row");
  range.append(el("span", "lbl", "历史范围"));
  for (const w of historyWindows()) {
    const b = el("button", "chip" + (state.detailHours === w.hours ? " is-on" : ""), w.label);
    b.type = "button";
    b.addEventListener("click", () => { state.detailHours = w.hours; openDetail(id); });
    range.append(b);
  }
  els.detailBody.append(range);
  if (!els.detail.open) els.detail.showModal();
  loadDetailHistory(n);
}
els.detailClose.addEventListener("click", () => els.detail.close());
els.detail.addEventListener("click", (e) => { if (e.target === els.detail) els.detail.close(); });
els.detail.addEventListener("close", () => { state.detailId = null; });

/* ---------- 演示模式（未配置/未登录自动进入，界面明确标注） ----------
   演示设备多位置：家里（飞牛 NAS、绿联 DXP、Windows 台式机、Mac、
   OpenWrt 路由器）、单位（Debian 服务器）、其他（一台离线旧笔记本）。 */
const GiB = 1024 ** 3;
function demoDevice(id, name, group, os, kernel, arch, cpuName, cores, memGiB, diskGiB, seed, extra) {
  const m = {
    uptime: 86400 * (2 + seed * 6) + 3600 * seed, cpu: 10 + seed * 5,
    load: [0.3 + seed * 0.18, 0.28 + seed * 0.14, 0.25 + seed * 0.1],
    mem_total: memGiB * GiB, mem_used: memGiB * GiB * (0.32 + seed * 0.06),
    swap_total: 2 * GiB, swap_used: GiB * 0.1,
    disk_total: diskGiB * GiB, disk_used: diskGiB * GiB * (0.28 + seed * 0.07),
    net_rx: (1.5 + seed * 2.8) * 1024 ** 2, net_tx: (0.8 + seed * 1.5) * 1024 ** 2,
  };
  return {
    id, name, group, location: "家里",
    os, kernel, arch, cpu_name: cpuName, cpu_cores: cores,
    containers: null, temp: null, online: true, offline_ago: null,
    agent_version: "demo", remark: "",
    month_rx: (30 + seed * 42) * GiB, month_tx: (22 + seed * 33) * GiB,
    day_rx: (1.6 + seed * 0.7) * GiB, day_tx: (1.1 + seed * 0.5) * GiB,
    total_rx: (420 + seed * 510) * GiB, total_tx: (310 + seed * 390) * GiB,
    metrics: m, _seed: seed, ...extra,
  };
}
function demoFleet() {
  return [
    demoDevice("demo-fnnas", "飞牛 NAS", "NAS", "fnOS", "6.12.18", "x86_64", "Intel N100", 4, 16, 12000, 1,
      { location: "家里", containers: 14, temp: 42, remark: "Hub 与影音库" }),
    demoDevice("demo-dxp", "绿联 DXP4800", "NAS", "UGOS Pro", "6.1.0", "x86_64", "Intel N100", 4, 8, 8000, 2,
      { location: "家里", containers: 6, temp: 45 }),
    demoDevice("demo-win", "Windows 台式机", "电脑", "Windows 11", "10.0.26100", "x86_64", "AMD Ryzen 7 7800X3D", 8, 32, 2000, 3,
      { location: "家里", temp: 58 }),
    demoDevice("demo-mac", "MacBook Pro", "电脑", "macOS 15", "24.2.0", "arm64", "Apple M3 Pro", 11, 18, 512, 4,
      { location: "家里", temp: 51 }),
    demoDevice("demo-debian", "Debian 服务器", "服务器", "Debian 12", "6.1.0-28", "x86_64", "Intel i5-12400", 6, 32, 4000, 5,
      { location: "单位", containers: 22, temp: 47, remark: "单位服务都在这" }),
    demoDevice("demo-openwrt", "OpenWrt 路由器", "网络", "OpenWrt 24.10", "6.6.73", "aarch64", "MediaTek MT7986", 4, 1, 8, 6,
      { location: "家里", temp: 55 }),
    demoDevice("demo-old", "旧笔记本（离线示例）", "电脑", "Windows 10", "10.0.19045", "x86_64", "Intel i5-8265U", 4, 8, 256, 7,
      { location: "其他", online: false, metrics: null, offline_ago: 5400 }),
  ];
}
function demoTick() {
  const t = Date.now() / 1000;
  for (const n of state.nodes || []) {
    if (!n.metrics) continue;
    const sd = n._seed || 1;
    n.metrics.cpu = clamp(24 + 18 * Math.sin(t / 17 + sd * 1.7) + 7 * Math.sin(t / 5 + sd), 2, 96);
    n.metrics.net_rx = Math.max(0.15, 5 + 4.5 * Math.sin(t / 11 + sd * 2.3)) * 1024 ** 2 * (0.5 + sd * 0.22);
    n.metrics.net_tx = Math.max(0.08, 3 + 2.6 * Math.sin(t / 13 + sd)) * 1024 ** 2 * (0.5 + sd * 0.18);
    n.metrics.mem_used = n.metrics.mem_total * clamp(0.46 + 0.11 * Math.sin(t / 47 + sd), 0.1, 0.95);
    n.metrics.uptime += 2;
    n.metrics.load = n.metrics.load.map((v, i) => Math.max(0.02, v + Math.sin(t / 19 + sd + i) * 0.03));
    if (num(n.temp) != null) n.temp = clamp(n.temp + Math.sin(t / 23 + sd) * 0.4, 35, 75);
  }
  pushTrafficSample();
  render();
}
function demoHistory(n, hours) {
  const points = Math.min(360, Math.max(180, hours * 6));
  const now = Math.floor(Date.now() / 1000);
  const span = hours * 3600;
  const sd = n._seed || 1;
  const metrics = [];
  for (let i = 0; i < points; i++) {
    const ts = now - span + Math.floor(span * i / (points - 1));
    const ph = i / points * Math.PI * 6 + sd;
    metrics.push({
      ts, cpu: clamp(28 + 20 * Math.sin(ph) + 6 * Math.sin(ph * 3.1), 1, 98),
      mem_pct: clamp(48 + 12 * Math.sin(ph * 0.6), 5, 95),
      disk_pct: 40 + sd * 4,
      net_rx: Math.max(0.1, 6 + 5 * Math.sin(ph * 1.3)) * 1024 ** 2,
      net_tx: Math.max(0.1, 3.5 + 3 * Math.cos(ph * 1.1)) * 1024 ** 2,
    });
  }
  return { metrics };
}

/* ---------- 实时连接：Beszel 轮询（5 秒）/ 演示 tick ---------- */
let pollTimer = null, demoTimer = null;
function receive(list) {
  state.nodes = list;
  pushTrafficSample();
  showError(null);
  setConn("ok", DEMO ? "演示数据" : "实时连接");
  render();
}
async function fetchNodes() {
  if (DEMO) return;
  try {
    receive(await fetchBeszelNodes());
  } catch (e) {
    setConn("bad", "连接中断");
    showError(e.message + (state.nodes ? "（下方为上次成功获取的数据）" : ""));
    if (e.status === 400 || e.status === 401) openLogin();
  }
}
function startLive() {
  stopLive();
  if (DEMO) {
    state.nodes = demoFleet();
    trafficHistory.length = 0;
    /* 预填约 2 分钟演示波形，避免首屏只有一条直线 */
    for (let i = 59; i >= 0; i--) {
      const rates = {};
      for (const n of state.nodes) {
        const sd = n._seed || 1;
        rates[n.id] = n.metrics ? [
          Math.max(0.15, 5 + 4.5 * Math.sin(-i / 5.5 + sd * 2.3)) * 1024 ** 2 * (0.5 + sd * 0.22),
          Math.max(0.08, 3 + 2.6 * Math.sin(-i / 6.5 + sd)) * 1024 ** 2 * (0.5 + sd * 0.18),
        ] : [0, 0];
      }
      trafficHistory.push({ t: Date.now() - i * 2000, rates });
    }
    setConn("ok", "演示数据");
    render();
    demoTimer = setInterval(() => { if (!document.hidden) demoTick(); }, 2000);
  } else {
    fetchNodes();
    pollTimer = setInterval(() => { if (!document.hidden) fetchNodes(); }, 5000);
  }
  updateLoginBtn();
}
function stopLive() {
  clearInterval(pollTimer); clearInterval(demoTimer);
  pollTimer = demoTimer = null;
}
els.retryBtn.addEventListener("click", () => { if (DEMO) openLogin(); else fetchNodes(); });

/* ---------- 登录 ---------- */
function updateLoginBtn() {
  els.loginBtn.textContent = DEMO ? "登录 Beszel" : "已登录 · 退出";
  els.logoutBtn.hidden = DEMO;
}
function openLogin() {
  if (!BESZEL_URL) {
    showError("尚未配置 Beszel Hub 地址：请在 config.js 里填写 beszelUrl 后刷新。当前为演示模式。");
    return;
  }
  els.loginError.hidden = true;
  if (!els.login.open) els.login.showModal();
}
els.loginBtn.addEventListener("click", () => {
  if (!DEMO) { /* 已登录：退出回演示 */
    localStorage.removeItem(SHORT + ":token");
    DEMO = true;
    startLive();
    return;
  }
  openLogin();
});
els.loginClose.addEventListener("click", () => els.login.close());
els.login.addEventListener("click", (e) => { if (e.target === els.login) els.login.close(); });
els.logoutBtn.addEventListener("click", () => {
  localStorage.removeItem(SHORT + ":token");
  DEMO = true;
  els.login.close();
  startLive();
});
els.loginForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  els.loginError.hidden = true;
  try {
    await beszelLogin(els.loginEmail.value.trim(), els.loginPassword.value);
    els.loginPassword.value = "";
    DEMO = false;
    els.login.close();
    startLive();
  } catch (err) {
    els.loginError.textContent = err.message || "登录失败";
    els.loginError.hidden = false;
  }
});

/* ---------- 工具栏事件 ---------- */
els.search.addEventListener("input", () => { state.search = els.search.value; render(); });
document.querySelectorAll("[data-status]").forEach((b) => {
  b.addEventListener("click", () => {
    state.status = b.dataset.status;
    document.querySelectorAll("[data-status]").forEach((x) => {
      x.classList.toggle("is-on", x === b);
      x.setAttribute("aria-pressed", String(x === b));
    });
    render();
  });
});
if ([...els.sort.options].some((o) => o.value === state.sort)) els.sort.value = state.sort;
els.sort.addEventListener("change", () => {
  state.sort = els.sort.value;
  localStorage.setItem(SHORT + ":sort", state.sort);
  render();
});
document.addEventListener("keydown", (e) => {
  if (e.key === "/" && !/INPUT|SELECT|TEXTAREA/.test(document.activeElement?.tagName || "")
      && !els.detail.open && !els.login.open) {
    e.preventDefault();
    els.search.focus();
  }
});

/* ---------- 启动 ---------- */
(function init() {
  render();
  startLive();
  const openId = params.get("node");
  if (openId) openDetail(openId);
})();
