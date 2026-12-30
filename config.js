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
  /* 位置全自定义：不用预先定义位置清单。每台设备在 devices 里写
     location 自由文本（如 "家里"、"单位"、"老家"、"机房"），
     「位置分布」面板分区与右侧位置分类都会按设备实际 location
     自动生成：有什么位置显示什么，台数/在线数自动统计。
     只有一个位置时面板单区铺满、右侧分类自动隐藏（不冗余）；
     没标 location 的设备落入「未分类」。
     改位置只需改下面 devices 里对应设备的一处 location，无需改代码。

     locations（可选）：仅用于给位置排序，如 ["家里", "单位"]；
     不填/留空则按设备出现顺序排。列了但没有设备的位置不会显示。
     locationLabels（可选）：显示名映射，如 { home: "家里", office: "单位" }，
     设备 location 写 home/office、界面显示家里/单位；不配则原样显示。 */
  locations: [],
  locationLabels: {},
  /* 设备映射（可选）：按 Beszel 里系统名匹配，覆盖分组/位置/图标。
     左侧分类是这里的 group（自定义分组），右侧按 location 自动分类。
     没写到的设备：分组按系统类型自动归类，位置落入「未分类」区。

     场景① 临时全在家里：所有设备 location 都写 "家里"
       （或干脆都不写 locations），面板就是一个「家里」区，
       右侧位置分类自动隐藏。
     devices: {
       "fnnas":   { group: "NAS",  location: "家里" },
       "OpenWrt": { group: "网络", location: "家里" },
       "mypc":    { group: "电脑", location: "家里" },
     },

     场景② 后期家里+单位：把单位设备的 location 改成 "单位" 即可，
       面板自动多出「单位」分区，右侧自动多出「单位」分类，
       不用改任何其他地方。
     devices: {
       "fnnas":     { group: "NAS",    location: "家里" },
       "OpenWrt":   { group: "网络",   location: "家里" },
       "office-pc": { group: "电脑",   location: "单位" },
       "vps-tokyo": { group: "服务器", location: "其他" },
     },
     兼容旧写法：place / room 字段仍可识别（值按位置理解），建议改名为 location。 */
  devices: {},
  footer: "",
};
