/* My World for Beszel 配置
   部署后改这里即可，不需要重新构建。
   beszelUrl 留空 = 演示模式（虚构的多位置设备数据，界面有明确标注）。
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
  /* 位置列表（按此顺序排版；没有设备的位置不显示）。
     设备不一定都在家里，可以有单位、其他地方，按需改名称与顺序。 */
  locations: ["家里", "单位", "其他"],
  /* 设备映射（可选）：按 Beszel 里系统名匹配，覆盖分组/位置/图标。
     左侧分类是这里的 group（自定义分组），右侧按 location 自动分类。
     没写到的设备：分组按系统类型自动归类，位置落入「未分类」区。
     例：
     devices: {
       "fnnas":     { group: "NAS", location: "家里" },
       "OpenWrt":   { group: "网络", location: "家里" },
       "office-pc": { group: "电脑", location: "单位" },
       "vps-tokyo": { group: "服务器", location: "其他" },
     },
     兼容旧写法：place / room 字段仍可识别（值按位置理解），建议改名为 location。 */
  devices: {},
  footer: "",
};
