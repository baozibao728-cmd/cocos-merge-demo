# 云朵甜品店 · Cocos Creator 合成（Merge-2）Demo

一个用 **Cocos Creator 3.8.8 + TypeScript** 写的 2D 合成小游戏：点生成器产出食材 → 两个相同的拖到一起合成更高级 → 凑齐顾客要的甜品交单 → 拿金币和经验升级。

- **在线试玩**：<https://baozibao728-cmd.github.io/cocos-merge-demo/>（手机竖屏打开效果最好）
- **发布目标**：网页（web-mobile）+ 微信小游戏（同一套代码，平台差异封装在 `platform/` 里）

> 玩法类型（Merge-2）是通用玩法；名字、题材、角色、美术、界面和合成链都是这个项目自己做的。

<p>
<img src="docs/images/screen_play.jpg" width="200" alt="新手引导：合成出面粉后去交单">
<img src="docs/images/screen_levelup.jpg" width="200" alt="升级奖励弹窗">
<img src="docs/images/screen_menu.jpg" width="200" alt="菜单：模拟离线、模拟改时间、载入旧存档">
<img src="docs/images/screen_bench.jpg" width="200" alt="DrawCall 测试（不合图）">
</p>

## 做了哪些系统

| 系统 | 要点 | 代码 |
|---|---|---|
| 棋盘 | 9×7 二维数组存数据，**数据层和显示层分开**；拖到空格=移动，同级=合成，不同物品=交换，满级/拖出棋盘=弹回 | `logic/BoardModel.ts`、`view/BoardView.ts` |
| 合成链配置 | JSON 配表：3 条链 × 7 级（烘焙 / 奶油冰淇淋 / 巧克力），启动时校验（级数、重复 id、生成器产出） | `resources/config/game_config.json`、`logic/ItemConfig.ts` |
| 生成器 | 点一下耗 1 体力，按权重随机产出；次数用完进入冷却，可花钻石加速 | `logic/GameLogic.ts` |
| 体力 | 只存「数值 + 上次恢复时间」，用时间戳补算离线恢复，余数不丢 | `logic/EnergyModel.ts` |
| 防改时间 | H5 读服务器 `Date` 头对时；时间只进不退（往回拨就冻结）；体力有上限 | `logic/TimeService.ts`、`platform/H5Platform.ts` |
| 订单 | 3 个顾客订单，交付得金币 + 经验，升级有奖励，交完自动刷新 | `logic/OrderModel.ts` |
| 仓库 | 把东西拖到背包按钮收纳，可花金币扩容；生成器的冷却状态一起保存 | `logic/InventoryModel.ts`、`ui/panels/InventoryPanel.ts` |
| 存档 | 带版本号（当前 v3），v1→v2→v3 迁移；读档时清洗数据；坏档自动用备份恢复 | `logic/SaveSystem.ts` |
| UI 框架 | 面板栈 + 单一遮罩 + 面板缓存；关面板时自动解绑事件 | `ui/UIManager.ts`、`ui/BasePanel.ts` |
| 事件总线 / 红点 | 有类型的 EventBus（支持按对象一次解绑）；红点树，子节点亮父节点自动亮 | `logic/EventBus.ts`、`logic/RedDotTree.ts` |
| 平台层 | `IPlatform` 接口（存储、激励视频、服务器时间）；H5 实现、微信实现、抖音占位 | `platform/` |
| 新手引导 | 3 步：点生成器 → 合成 → 交单，手指 + 气泡提示 | `logic/TutorialModel.ts`、`view/TutorialView.ts` |
| 调试面板 | 屏幕上显示 FPS、DrawCall、节点数；菜单里能模拟离线、模拟改时间、载入旧存档 | `view/DebugPanel.ts`、`ui/panels/MenuPanel.ts` |
| 对象池 | 棋子和特效节点复用，不反复创建销毁 | `logic/ObjectPool.ts` |

## 架构

```mermaid
flowchart TB
    subgraph 逻辑层["逻辑层 logic/（纯 TypeScript，不引用 cc，可以在 Node 里单元测试）"]
        GL["GameLogic<br/>门面：所有玩法规则"] --> BM["BoardModel<br/>二维数组棋盘"]
        GL --> EM["EnergyModel"] & OM["OrderModel"] & IM["InventoryModel"] & PM["PlayerModel"] & TM["TutorialModel"]
        GL --> TS["TimeService<br/>可信时间"]
        GL --> CFG["ItemConfig<br/>JSON 配表"]
        GL --> RD["RedDotTree"]
        GL -- emit --> BUS(("EventBus"))
        SAVE["SaveSystem<br/>版本号 + 迁移 + 备份"]
    end
    subgraph 显示层["显示层 view/ + ui/（Cocos 节点）"]
        BV["BoardView<br/>拖拽、动画、对象池"] & HV["HudView"] & OV["OrderBarView"] & UIM["UIManager<br/>面板栈"]
    end
    subgraph 平台层["平台层 platform/"]
        IP["IPlatform"] --> H5["H5Platform"] & WX["WechatPlatform"] & TT["DouyinPlatform（占位）"]
    end
    BUS -- on --> BV & HV & OV & UIM
    BV -- "drop(from, to)" --> GL
    MAIN["Main.ts<br/>组装：读档→对时→补算离线→搭界面"] --> GL & SAVE & IP
    SAVE --> IP
```

规则只写在逻辑层，显示层只做两件事：把玩家操作交给 `GameLogic`，再根据事件播动画。所以玩法可以不开浏览器、直接用 Node 测。

## 运行和打包

```bash
# 单元测试（Node 22.18+ / 26，用 Node 自带的 TypeScript 类型擦除，不需要装依赖）
npm test

# 用 Cocos Creator 3.8.8 命令行打包网页版，产物在 build/web-mobile
./tools/build.sh web-mobile

# 本地跑起来
python3 -m http.server 8765 --directory build/web-mobile
```

也可以直接用 Creator 3.8.8 打开本目录，场景是 `assets/scenes/main.scene`。界面全部由代码搭建，没有 prefab。

网址参数：`?debug=1` 打开调试面板；`?bench=...` 跑性能测试（见下文）。

### 微信小游戏

```bash
./tools/build.sh wechatgame   # 产物在 build/wechatgame，用微信开发者工具打开这个目录
```

- 打包后主包约 3.1 MB（微信要求主包不超过 4 MB）。性能测试用的那批「不合图」图片单独放进 `bench` 分包（1.3 MB），在 `settings/v2/packages/builder.json` 里配置成「小游戏平台用 subpackage」。
- `project.config.json` 里是 Creator 默认的测试 AppID，正式上传要换成自己注册的小游戏 AppID。
- 微信版的存档用 `wx.setStorageSync`，激励视频按微信官方 API 写好了，但没有广告位 ID，所以现在也走模拟广告。
- **还没有在微信开发者工具和真机上跑过**，目前只验证了能打出包、主包大小合规。

## 性能测试（实测数据）

测试环境：MacBook Pro（Apple M2 Max）、macOS 26.6、Google Chrome 158 无头模式，视口 430×860、DPR 2，打包后的 web-mobile 发布版（`debug=false`）。浏览器由 `tools/cdp.mjs` 通过 Chrome DevTools 协议自动打开、读结果。**这是桌面电脑上的数据，没有在真机（手机）上测过。**

### 1. DrawCall：不合图 vs 合图

**方法**：`?bench=dc` 把 9×7 棋盘铺满 63 个不同的物品（21 种物品 + 3 种生成器循环摆），等入场动画结束后连续采 60 帧 `device.numDrawCalls`；然后隐藏背景、顶栏、订单栏、底栏，只剩棋盘，再采 60 帧。

- `tex=single`：从 `bench` 分包加载同一批 PNG，每张图是一张独立纹理（不合图）
- `tex=atlas`：从 `resources/art/atlas` 加载，打包时 Auto Atlas 把 48 张图合成一张 510×1243 的图集
- `dyn=0/1`：关 / 开 Cocos 的动态合图（`dynamicAtlasManager`，默认是开的）

| 配置 | 整个界面 DrawCall | 只有棋盘 DrawCall |
|---|---|---|
| 不合图，关动态合图 | **95** | **71** |
| 不合图，开动态合图 | 18 | 1 |
| Auto Atlas 图集，关动态合图 | **18** | **1** |
| Auto Atlas 图集，开动态合图 | 18 | 1 |

每种配置跑 2 次，60 帧里每帧的数都一样（最小 = 最大）。场景节点数 413。

**结论**：
- 不合图时，相邻的精灵用的纹理不同，合不了批：棋盘 63 个物品 + 底板 + 角标就要 71 次。用图集后整个棋盘 **1 次**画完，整个界面从 95 降到 18。
- 棋盘只占 1 次，剩下的 17 次来自背景和棋盘外的界面（顶栏、订单栏、底栏）。那里文字很多，每个 Label 默认有自己的纹理，会打断合批，估计是主要原因。没有继续优化；可以试的方向是 Label 改用 BMFont 或「CHAR」缓存模式，这部分**没测**。
- 动态合图在这个场景里也能把不合图降到 18：图标都比较小，运行时会被拼进一张大纹理。但它在运行时占 CPU 和显存、图大了就不会被合，所以正式资源仍然用打包时的 Auto Atlas，动态合图只算兜底。

### 2. 频繁创建销毁 vs 对象池

**方法**：`?bench=pool&mode=new|pool&n=200&frames=300`。每帧把上一帧的 200 个节点全部回收，再拿 200 个新的放到随机位置（节点结构和棋盘上的棋子一样：1 个节点 + 3 个 Sprite）。

- `mode=new`：每次 `new Node` 并挂组件，回收时 `destroy()`
- `mode=pool`：从 `ObjectPool` 取，回收时放回池子

计时：每帧从 `Director.EVENT_BEGIN_FRAME` 到 `EVENT_END_FRAME` 的 CPU 时间（包含逻辑、销毁、渲染数据提交，不含 GPU），先跑 60 帧预热再采 300 帧。

| 方式 | 第几次 | 平均 ms | 中位数 ms | P95 ms | 最慢一帧 ms | 一共创建的棋子 |
|---|---|---|---|---|---|---|
| 每次 new / destroy | 1 | 4.44 | 4.4 | 4.8 | 9.7 | 72000 |
| 每次 new / destroy | 2 | 4.29 | 4.2 | 4.8 | 9.8 | 72000 |
| 每次 new / destroy | 3 | 4.37 | 4.3 | 4.9 | 10 | 72000 |
| 对象池 | 1 | 2.41 | 2.4 | 2.7 | 3 | 200 |
| 对象池 | 2 | 2.5 | 2.5 | 2.8 | 3.1 | 200 |
| 对象池 | 3 | 2.65 | 2.6 | 2.8 | 3 | 200 |

**结论**：
- 每帧换 200 个棋子时，对象池把每帧 CPU 时间从平均约 **4.3–4.4 ms 降到 2.4–2.7 ms**，最慢一帧从约 **10 ms 降到约 3 ms**。
- new 模式 300+60 帧一共创建了 72000 个棋子（每个棋子是 1 个父节点 + 3 个图片子节点），对象池只创建了 200 个，之后一直循环用。
- new 模式最慢的几帧明显更慢，原因应该是不断产生垃圾触发了 JS 垃圾回收（GC），这是推断，没有单独抓 GC 记录。
- 测试脚本也记录了 JS 堆内存的变化，但前后差值受 GC 时机影响很大（同一配置三次分别是 -5.6 / +12.1 / -4.2 MB），**不能当结论用**，只保留在原始数据里。
- 原始数据：[`docs/bench/results.json`](docs/bench/results.json)。

## 美术来源

- 所有物品、顾客、图标、背景，都是用 OpenAI 的图像生成（通过 Codex CLI 的 `image_gen`）按这个项目自己写的提示词生成的：先出 3 套甜品店概念图选方向（选了「云朵甜品店」），再以选中的概念图为参考逐个生成。
- 圆角底板、格子、红点、对勾这些 UI 形状是用 Python（PIL）画的。
- 每张图的提示词、参考图和 SHA-256 记录在 [`docs/art_provenance.json`](docs/art_provenance.json)；生图和裁切脚本在 `tools/art/`。原始大图（约 70 MB）没有放进仓库。

<p>
<img src="docs/images/concept_dessert_cloud.jpg" width="200" alt="概念图：云朵甜品店（选中）">
<img src="docs/images/concept_dessert_forest.jpg" width="200" alt="概念图：森林方向">
<img src="docs/images/concept_dessert_retro.jpg" width="200" alt="概念图：复古方向">
</p>

## 测试

- `npm test`：13 个 Node 单元测试，覆盖配置校验、拖拽四种结果、体力补算和余数、改时间冻结、服务器对时、新手引导完整流程和升级、生成器冷却、仓库、存档读写和离线补体力、v1→v3 迁移、坏档用备份恢复、红点树、事件总线和对象池。
- 打包后用 `tools/cdp.mjs` 在无头 Chrome 里自动点完：生成 → 合成 → 交单 → 升级 → 刷新页面后棋盘一致；收纳 / 取出；模拟看广告；模拟离线 2 小时（体力 5→50）；模拟时间往回拨（检测到，体力不涨）；载入 v1 旧存档（自动升级到 v3）。

## 关于 AI 辅助

这个项目在 AI 编程助手（Claude Code）的协助下完成：题材、玩法方向和美术方向由我选定，代码主要由 AI 编写，美术由 AI 生图。我负责试玩验收，并把每个系统的原理整理成了学习笔记。README 里的每一个数字都来自实际运行，测试方法和脚本都在仓库里，可以复现。

## 目录

```
assets/
  scenes/main.scene        唯一的场景，Canvas 上挂 Main
  scripts/
    Main.ts                入口：组装各系统、自动存档、性能测试入口
    logic/                 纯 TS 逻辑层（无 cc 依赖）
    view/                  棋盘、顶栏、订单栏、底栏、引导、调试面板
    ui/                    UIManager、BasePanel、各个弹窗
    platform/              IPlatform 和 H5 / 微信 / 抖音实现
    bench/PoolBench.ts     对象池对比测试
  resources/
    config/game_config.json  合成链、生成器、顾客、数值
    art/atlas/             正式图片（Auto Atlas 打包成图集）
  bench/single/            同一批图片的不合图副本（只给 DrawCall 测试用，单独分包）
tests/                     Node 单元测试
tools/
  build.sh                 Creator 命令行打包
  cdp.mjs                  无头 Chrome 自动化（测试 + 性能测试）
  art/                     生图提示词和图片处理脚本
docs/                      README 用的截图、概念图、美术来源记录
```
