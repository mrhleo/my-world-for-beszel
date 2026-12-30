/* My World for Beszel 配置
   部署后改这里即可，不需要重新构建。
   beszelUrl 留空 = 演示模式（虚构的家里设备数据，界面有明确标注）。
   填上 Beszel Hub 地址（如 "http://192.168.1.10:8090"）后，
   页面会要求用 Beszel 账号登录（建议建只读账号，见 README）。 */
window.MY_WORLD_CONFIG = {
  /* Beszel Hub 地址。推荐同域反代后填 "/beszel" 并把 /beszel/ 反代到 Hub，
     或直接填局域网地址（注意 CORS，见 README）。 */
  beszelUrl: "",
  siteName: "My World · 家",
  siteSub: "Beszel 家庭设备",
  /* 默认配色：auto 跟随系统 / dark 夜间 / light 白天 */
  colorMode: "auto",
  accent: "aurora",
  /* 网络拓扑的中心设备：填 Beszel 里的系统名（如 "OpenWrt"）。
     留空自动选「网络」分组设备（路由器），再没有就选第一台在线设备。 */
  centerDevice: "",
  /* 房间分布板块的房间列表（按此顺序排版；没有设备的房间不显示）。
     改成你家的房间名即可。 */
  rooms: ["书房", "客厅", "弱电箱", "卧室"],
  /* 设备映射（可选）：按 Beszel 里系统名匹配，覆盖分组/位置/房间/图标。
     没写到的设备：分组按系统类型自动归类，位置为「家里」，
     房间落入「其他」区。
     例：
     devices: {
       "fnnas":   { group: "NAS", room: "客厅" },
       "OpenWrt": { group: "网络", room: "弱电箱" },
       "vps-tokyo": { group: "服务器", place: "远程", room: "其他" },
     }, */
  devices: {},
  footer: "",
};
