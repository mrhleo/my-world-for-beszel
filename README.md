# My World for Beszel · 液体玻璃我的家（家庭版原型 v0.1.2）

把极简探针主题 **My World · 液体玻璃我的地球** 复用到 [Beszel](https://beszel.dev)：
独立静态前端（原生 HTML/CSS/JS，零构建），部署在 NAS 上与 Beszel Hub 并存，
读 Beszel 的 PocketBase API 展示各位置的设备（位置全自定义，如家里/单位/其他）；Beszel 原生界面继续做后台管理
（加设备、告警、Docker、硬盘 SMART）。

> 当前为原型：未配置 Hub 时自动演示模式（虚构多位置设备，界面明确标注）。
> 接真实 Hub 后登录即可看真实数据。

## 功能

- 液体玻璃视觉、昼夜双主题（跟随系统/手动切换）、强调色
- 顶部四板块一排（桌面等宽，平板 2 列，手机 1 列堆叠）：
  ① **网络拓扑**：路由器居中、设备环绕，白色连线粗细/亮度随实时速率，
     流动动画，离线虚线灰圈，角标「最忙 · 设备」，点击设备开详情
  ② **位置分布**：分区按设备 `location` 自由文本自动生成（有什么位置显示什么），设备落点（图标+名称+在线点），每区标注在线数；只有一个位置时单区铺满
  ③ **实时流量**：上下行大数字等大 + 双色波形（最近 60 个采样）+
     Top3 流量排行，底部本月/今日/累计流量
  ④ **设备状态**：在线大圆环 + 离线提示，小仪表平均 CPU / 平均内存 /
     硬盘容量 / 最高温度，底部最高 CPU 设备与硬盘已用/总容量
- 原总览 6 框数据全部并入四板块；分组/位置筛选时四板块与卡片同步跟随
- 设备卡片 4 列：CPU/内存/磁盘进度条、上下行速率、负载、运行时间、
  Docker 容器数、温度、系统/内核/CPU 核数
- 左侧自定义分组筛选（NAS/电脑/服务器/网络，config 驱动）、右侧位置自动分类
  （按设备实际 `location` 自动收集：全部位置 + 有设备的位置带台数，点选过滤再点取消；
  只有一个位置时整组隐藏，避免冗余）、
  搜索、在线/离线筛选、多种排序；与分组/搜索/在线状态 AND 组合
- 设备详情弹窗：静态信息 + CPU/内存/磁盘与网络速率历史曲线
  （1 小时 / 6 小时 / 1 天 / 7 天 / 30 天）
- 拓扑中心设备与位置映射均可在 config.js 配置（见下）

## 快速开始（演示）

直接用任意静态服务器打开本目录即可看到演示数据：

```bash
python3 -m http.server 8088
# 浏览器打开 http://localhost:8088
```

## 部署到 NAS（局域网自用）

1. 把本目录放到 NAS（如飞牛/绿联的 docker 文件夹）。
2. 改 `config.js`：`beszelUrl` 填 Beszel Hub 地址，
   如 `"http://192.168.1.10:8090"`；按需给设备标 `location`（见下「位置全自定义」）。
3. `docker compose up -d`（见 `docker-compose.yml`，
   里面有可选的 Beszel Hub 服务示例）。
4. 局域网打开 `http://NAS的IP:8088`，点右上角「登录 Beszel」。

### 只读账号（强烈建议）

不要用 Beszel 管理员账号登录本前端。在 Beszel 里建一个普通用户，
把要展示的设备分享给它（或开 `SHARE_ALL_SYSTEMS`），用这个只读账号登录。
令牌保存在浏览器 localStorage，退出登录即清除。

### CORS 与反代

前端与 Hub 不同源时浏览器会拦跨域请求。二选一：

- **同域反代（推荐）**：打开 `nginx.conf` 里注释的 `/beszel/` 反代，
  `config.js` 里 `beszelUrl` 填 `"/beszel"`。
- 或在 Beszel/PocketBase 侧放行本前端来源（不推荐改 Hub 安全设置）。

### 安全提示

- **不要把本前端和 Beszel Hub 映射到公网。** 家里自用只走局域网；
  外网想看，用 Tailscale/WireGuard 连回家。
- 本前端只读数据，不写 Beszel 任何东西。

## 配置（config.js）

| 项 | 说明 |
|---|---|
| `beszelUrl` | Beszel Hub 地址；留空 = 演示模式 |
| `siteName` / `siteSub` | 左上角标题 |
| `colorMode` | `auto` / `dark` / `light` |
| `accent` | 强调色（aurora/emerald/violet/amber/rose） |
| `centerDevice` | 网络拓扑中心设备的系统名；留空自动选「网络」分组（路由器） |
| `locations` | 可选，仅用于位置排序，如 `["家里", "单位"]`；不填按设备出现顺序。位置集合由设备 `location` 自动生成，列了但无设备的位置不显示 |
| `locationLabels` | 可选，位置显示名映射，如 `{ home: "家里", office: "单位" }`；不配则原样显示 |
| `devices` | 按 Beszel 系统名覆盖分组/位置/图标，如 `"fnnas": { group: "NAS", location: "家里" }`、`"office-pc": { group: "电脑", location: "单位" }`；左侧分类用 `group`（自定义），右侧按 `location` 自动分类；未标 `location` 的设备落入「未分类」区。旧版 `place` / `room` 字段仍兼容识别（值按位置理解），建议改名为 `location` |

### 位置全自定义（改位置只改 config 一处）

位置不用预先定义：每台设备在 `devices` 里写 `location` 自由文本
（家里/单位/老家/机房……随便写），「位置分布」面板分区与右侧位置分类
都会自动生成，台数/在线数自动统计。

- **场景① 临时全在家里**：所有设备 `location: "家里"`（`locations` 不用填）。
  面板是单个「家里」区铺满，右侧位置分类自动隐藏，不出现冗余的「全部位置/家里」。
- **场景② 后期家里+单位**：把单位设备的 `location` 改成 `"单位"` 即可，
  面板自动多出「单位」分区，右侧自动多出「单位」分类（带台数），无需改代码。
- 想固定顺序再填 `locations: ["家里", "单位"]`；想用英文值配中文显示，
  用 `locationLabels: { home: "家里", office: "单位" }`。

## Beszel API 映射口径

Beszel 字段是压缩短键，适配层全部容错（缺失只显示 —）：

- 登录：`POST /api/collections/users/auth-with-password` → token 存 localStorage。
  注意 token 失效时列表接口可能返回空列表而非 401，前端会提示重新登录。
- 设备与实时指标：`GET /api/collections/systems/records` 的 `info`
  （`cpu` CPU%、`mp` 内存%、`dp` 磁盘%、`bb` 总带宽字节/秒、`la` 负载、
  `u` 运行秒数、`dt` 温度、`efs` 额外文件系统%、`v` Agent 版本、`os` 系统枚举）。
- 静态信息：`system_details`（主机名/系统/内核/CPU 型号/核数/内存）。
- 总量与带宽方向：每台最新一条 `system_stats`（`type='1m'`）的 `stats`
  （`m/mu` 内存 GB、`d/du` 磁盘 GB、`b` = [上行, 下行] 字节/秒、
  `ni` 网卡累计流量、`s/su` Swap）。
- 容器数：`containers` 集合按 `system` 计数。
- 历史曲线：`system_stats` 按时间窗选粒度（1m/20m/120m）。
- 刷新：5 秒轮询（原型不用 PocketBase realtime，够用且简单）。
- **流量口径**：Beszel 没有流量额度概念。累计流量取网卡累计计数；
  本月/今日流量真实接入时应由 `system_stats` 速率积分推导，
  原型演示数据为虚构合理值，真实模式下暂为 0，接入时再补积分逻辑。
- 硬盘容量总览为各在线设备主盘（根文件系统）合计；
  多盘设备详情以 Beszel 原生界面为准。

## 资产与许可

- 代码 MIT（见 LICENSE），与极简探针版 My World 同源复用液体玻璃视觉；
  四板块（拓扑/位置/流量/状态）为家庭场景原创实现，无第三方资产。
- Beszel 本体为其各自许可，本项目不包含 Beszel 代码。
