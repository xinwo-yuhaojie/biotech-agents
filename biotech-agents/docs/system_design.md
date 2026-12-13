# 3D 板块升级 — 架构设计 + 任务分解（mol3d.js 改造）

> 架构师：**高见远（Bob / software-architect）**
> 输入：`PRD`（开放任意结构 + 交互分析；导入仅做 PDB ID 搜索 + 本地上传，不做 SMILES→3D）
> 主文件：`js/mol3d.js`（IIFE，`window.BioMol3D = { init, resize, DATA }`，约 1665 行）
> 纪律（硬边界）：不改 `#molSelect/#molInfo/#molViewer/#molSpinner/#molMsg`；不改 `index.html`；不改既有 `SDF`/`DATA` 内嵌数据；小分子仍走「内嵌 SDF + `addModel(sdf,'sdf')`」；大分子仍走 `$3Dmol.download('pdb:XXXX', …)`；**纯前端、无构建、0 新增依赖**。

---

## Part A · 系统设计

### 1. 实现方案与框架选型（Implementation Approach）

| 项 | 结论 |
|---|---|
| 技术难点 | ① 单文件 IIFE 就地扩展，不能破坏既有 `render/renderSdf/renderPdb/applyStyle/renderInfo/buildBar` 契约；② 在 3Dmol 2.5.5 上实现「点击拾取」做标注/测量——其 click API 行为需实机验证（见 §8 风险）；③ 标注/测量/氢键/接触均为 **overlay shapes**（模型坐标），须随旋转持久、且切换结构自动清空、重排样式时不误删；④ 上传大文件/失败的具体提示与重新上传入口；⑤ 纯前端、不引入任何构建或新库。 |
| 框架/库 | **无新增依赖**。沿用 3Dmol@2.5.5（index.html 的 CDN integrity 引入）、原生 `FileReader`、原生 DOM 动态插入控件。样式复用现有 `tokens.css`/`style.css` 的 `.mol-bar*`/`.mol-btn[aria-pressed="true"]` 原语。 |
| 架构模式 | 沿用现有「数据常量 + 函数式渲染 + 事件委托 + 状态位驱动」的轻量 MVC（state bits = Model，`buildBar`/overlay = View，`onPick`/toggle = Controller）。新增的「分析交互」作为一组**正交状态位**（pickOn/measureOn/hbondOn/contactOn）叠加在既有渲染之上，互不互斥。 |
| 关键决策 | 标注/测量/氢键/接触一律用 **overlay shapes + labels**（模型坐标），**不改 atom style**，因此 `applyStyle()`（`setStyle`）重排不会抹掉它们；切换结构靠既有 `viewer.clear()`（清 model+shape+label+surface）双保险清空，并同步复位 JS 注册表。 |

**为何不回退/不引入新东西**：3Dmol 不支持 SMILES（旧版因此全失败），本次继续内嵌 SDF + `addModel`；PDB 搜索复用现有 `download` 写法与超时/失败处理；上传复用 `addModel(text, fmt)`。`hbond/contact/measure` 全部用 3Dmol 既有 `addLine/addSphere/addLabel` 实现，无需新几何库。

### 2. 文件列表与改动点（File List）

| 文件 | 改动 | 说明 |
|---|---|---|
| `js/mol3d.js` | **改（主）** | 见 §3/§4：新增状态位、overlay 注册表、加载组/分析组工具栏、文件输入、`loadPdbId/handleFile/renderUpload/onPick/handlePick/addMeasurement/drawMeasurement/computeHBonds/computeContacts/clearAnalysisOverlays/clearPick/clearMeasure/toggle*/ensureFileInput/ensureSource/detectFmt`；改造 `buildBar/render/renderPdb/renderSdf/renderInfo`；导出新增 `_internal`（纯函数，供 QA）。 |
| `css/style.css` | **改（次）** | 在现有 `.mol-btn[hidden]`（line 1485）之后、`@media(max-width:920px)` 之前，追加：`.mol-pdb-input`（输入框）、`.mol-upload-input[hidden]`（隐藏文件框）、`.mol-bar-sep`（组间分隔）、移动端让 toggle 按钮优雅换行。**全部走 tokens 变量，零硬编码色值**。 |
| `index.html` | **不改** | `#molViewer` 容器、`.mol-stage` 容器、五个 DOM id 均不动；工具栏与文件框由 `buildBar()/ensureFileInput()` 动态插入 `.mol-stage`。 |
| `tools/qa_mol3d_verify.cjs` | **新增** | Node 侧 QA：stub `window/$3Dmol/document`，require `js/mol3d.js`，断言 `BioMol3D._internal` 的 `detectFmt/dist3/angleDeg/findHBonds/findContacts`、DATA 长度 28、mode 位默认值、click 回调签名探测（jsdom-free 轻量桩）。 |
| `docs/system_design.md` · `docs/class-diagram.mermaid` · `docs/sequence-diagram.mermaid` | 新增/覆盖 | 本文档与配套图（已覆盖旧版 kaoyan 文档）。 |

> **不动**：`app.js`（已 `BioMol3D.init/resize` 懒加载）、`server.js`（仅静态 + 聊天代理）、既有 `SDF`/`DATA` 数据、`package.json`。

### 3. 数据结构与接口（类图 + 接口表）

类图见 `docs/class-diagram.mermaid`，要点如下。

#### 3.1 运行时状态（新增，挂在 IIFE 闭包内）
```js
// —— 正交模式位（任意叠加，互不互斥）——
let pickOn = false, measureOn = false, hbondOn = false, contactOn = false;
let clickBound = false;            // 防止重复绑定全局 click
let fileInputEl = null;            // 隐藏的 <input type=file>

// —— 测量状态：累积点（模型坐标），最多 4 个，第 5 个起开新测量 ——
let measureAtoms = [];             // Atom[]（含 .x/.y/.z/.elem/.resi…）

// —— overlay 注册表：按 kind 分桶，value={isLabel,obj} ——
// 用于「清除标注/清除测量/关氢键/关接触」精准 remove，而不误删其它 overlay
let overlay = { pick: [], measure: [], hbond: [], contact: [] };

// —— 色值（共享知识 §7）——
const C_PICK   = 0xFFD400;  // 亮黄高亮
const C_MEAS   = 0xFFFFFF;  // 测量白线
const C_HBOND  = 0x00C2D1;  // 氢键青
const C_CONTACT= 0x9AA0A6;  // 接触灰
```

#### 3.2 Item 新增字段（与既有的 `DATA` 条目共存）
| 字段 | 取值 | 来源 |
|---|---|---|
| `source` | `'预设' \| '搜索' \| '上传'` | preset 由 `ensureSource()` 补 `'预设'`；搜索/上传合成 item 时显式赋值 |
| `fileName` | String | 上传时记录原文件名 |
| `text` | String | 上传时保存原始文件文本 → `renderUpload` 走 `addModel(text, fmt)` |
| `fmt` | `'pdb'\|'sdf'\|'mol2'` | 上传时 `detectFmt(name)` 得到 |

#### 3.3 新增函数签名（接口表）
| 函数 | 签名 | 作用 | 调用方 |
|---|---|---|---|
| `loadPdbId` | `(id:String):void` | 校验 4 位 ID、合成 `source:'搜索'` 的 item、复用 `render→renderPdb` | 搜索按钮 / 回车 |
| `handleFile` | `(file:File):void` | 大小校验 → `detectFmt` → `FileReader` → 合成 `source:'上传'` item → `renderUpload` | 文件 input change |
| `renderUpload` | `(item:Item):void` | `addModel(text,fmt)` + 原子数>0 判定 + `applyStyle/zoomTo/renderInfo` + 若开氢键/接触则重算 | `render` |
| `onPick` | `(atom, shape):void` | 全局 click 回调；按 `pickOn/measureOn` 分派 `handlePick` / `addMeasurement` | `viewer.on('click')` |
| `handlePick` | `(atom):void` | 残基 vs 原子判定 → 黄色 overlay 球 + 标注 → 入 `overlay.pick` | `onPick` |
| `addMeasurement` | `(atom):void` | `measureAtoms.push(atom)` → `drawMeasurement()` | `onPick` |
| `drawMeasurement` | `():void` | 按点数画白线 + 序号标签 + 距离/角度/二面角文本 | `addMeasurement` |
| `computeHBonds` | `():void` | `Geom.findHBonds(model)` → 青色虚线 → `overlay.hbond` | `toggleHBond` / 加载成功 |
| `computeContacts` | `():void` | `Geom.findContacts(model)` → 灰色虚线 → `overlay.contact` | `toggleContact` / 加载成功 |
| `togglePick/Measure/HBond/Contact` | `():void` | 翻转状态位 + `aria-pressed` + （氢键/接触）即时绘/删 | 工具栏按钮 |
| `clearPick` / `clearMeasure` | `():void` | 仅清对应 `overlay` 桶 + （测量）复位 `measureAtoms` | 「清除标注/清除测量」按钮 |
| `clearAnalysisOverlays` | `():void` | 复位所有模式叠加态 + 精准 remove 全部 overlay（结构切换时调用） | `render` |
| `ensureFileInput` | `():void` | 创建隐藏 `<input type=file accept=".pdb,.sdf,.mol2">` 挂到 `.mol-stage` | `buildBar` |
| `ensureSource` | `(item):void` | 给 preset 条目补 `source='预设'`（幂等） | `render` |
| `detectFmt` | `(name:String):'pdb'\|'sdf'\|'mol2'\|null` | 按扩展名返回格式，非允许返回 `null` | `handleFile` |

#### 3.4 与既有函数的调用关系
- `render(item)`：**顶部**先 `clearAnalysisOverlays()`（CLEAN-1），再 `ensureSource(item)`；dispatch：有 `item.sdf`→`renderSdf`；有 `item.pdbId`→`renderPdb`（下载）；有 `item.text`→`renderUpload`。成功路径后补 `if(hbondOn) computeHBonds(); if(contactOn) computeContacts();`。
- `buildBar()`：在 `g1`(表示法) 前插入 `g0`(加载组：PDB 输入框+搜索+上传)；在 `g3`(视角组) 后插入 `g4`(分析组：pick/measure/hbond/contact toggle + 清除)；并 `ensureFileInput()`。
- `ensureViewer()`：viewer 创建后若 `!clickBound` 则 `viewer.on('click', onPick); clickBound=true`。
- `applyStyle()`：**不改**（仅 `setStyle` + `removeAllSurfaces`，不删 overlay shapes/labels）。
- `renderInfo(item, stats)`：新增「来源」行（预设/搜索/上传）与（上传时）「文件名」行；`cid`/`pdbId` 缺失时跳过对应外链，避免空链接。

### 4. 程序调用流程（见 `docs/sequence-diagram.mermaid`）

共 6 条时序（a）PDB 搜索加载；（b）文件上传解析；（c）拾取标注；（d）测量（2/3/4 点）；（e）氢键/接触开关；（f）切换结构清理。要点：
- **(a)/(b)** 全部复用既有 `loadToken` 防竞态、`PDB_TIMEOUT_MS` 超时、回调内「原子数>0 才算成功」；来源分别标 `'搜索'`/`'上传'`，离线时 preset/上传照常、`download` 空 model 走 `pdbFail`。
- **(c)/(d)** 由同一 `onPick(atom, shape)` 分派：点中原子时若 `pickOn` 则标注、若 `measureOn` 则累加测量点；overlay 落在模型坐标，旋转自动跟随（不另画）。
- **(e)** 氢键/接触是一次性计算 + 绘线，与 `applyStyle` 的 `setStyle` 互不干扰；开关关闭时只删本类 overlay。
- **(f)** 切换结构：`clearAnalysisOverlays()` 复位注册表 + `renderSdf/renderPdb/renderUpload` 内 `viewer.clear()` 双保险清空 shapes/labels/models；加载成功后若 toggle 仍开则重算氢键/接触。

### 5. 待明确事项（设计已拍板，记录决策）

| # | 决策 |
|---|---|
| 1 | **模式叠加**：pick/measure/hbond/contact 为 4 个独立开关位，任意叠加（推荐）。切换结构**保留**开关位，只清 overlay 与进行中的测量点。 |
| 2 | **氢键判定**：固定阈值——donor(重原子 N/O)…acceptor(O/N) 距离 `D···A ≤ 3.5 Å` 且 `D-H···A` 角 `≥ 120°`。先固定阈值，P2 再做可调 UI（HBOND-3）。 |
| 3 | **MOL2**：本次支持 `addModel(text,'mol2')`；缺二级结构/电荷时降级（LABEL 解析，不崩），缺项不强制。 |
| 4 | **标注/测量生命周期**：随结构旋转持久（overlay shapes，非改 atom style）；切换结构自动清空（CLEAN-1）；P2 再做复制/导出（MEAS-2）。 |
| 5 | **残基高亮实现**：因 PRD 要求「用 overlay 非改 style」，残基高亮用「残基质心半透明黄球 + 标签」表达，原子高亮用「原子坐标黄球 + 标签」。 |

---

## Part B · 任务分解

### 6. 依赖包列表（0 新增）
- **0 新增 npm 依赖**。`FileReader` 为浏览器原生；3Dmol@2.5.5 已由 `index.html` 引入（带 integrity）；几何计算（距离/角度）为自写纯函数。`package.json` 不动。`server.js` 不变。

### 7. 任务列表（有序，含依赖，按实现顺序）

> 用户 PRD 显式要求 T1→T8 八步拆分（且本任务为既有单文件就地扩展、无新配置文件），故按可读性拆 **T1–T8**；末尾附「合并到 ≤5 任务」映射以备合规。

| ID | 任务名 | 源文件 | 关键改动（函数/区段） | 依赖 | 优先级 |
|----|--------|--------|----------------------|------|--------|
| **T1** | 基础设施：状态位 + overlay 注册表 + 工具栏骨架 + 文件框 + 全局 click | `js/mol3d.js`, `css/style.css` | 新增状态位 `pickOn/measureOn/hbondOn/contactOn/clickBound/fileInputEl`、`measureAtoms`、`overlay{pick,measure,hbond,contact}`、`C_PICK/C_MEAS/C_HBOND/C_CONTACT`；改造 `buildBar()`（新增 `g0` 加载组：PDB 输入框 + 搜索 + 上传；`g4` 分析组：4 个 toggle + 清除）；新增 `ensureFileInput()`、`togglePick/Measure/HBond/Contact` 骨架（先只翻状态位+aria-pressed，绘逻辑留待 T3–T5）；`ensureViewer()` 内 `viewer.on('click', onPick)`；`css` 加 `.mol-pdb-input/.mol-upload-input[hidden]/.mol-bar-sep` 及移动端换行 | — | P0 |
| **T2** | 加载：PDB 搜索 + 本地上传 | `js/mol3d.js` | `loadPdbId(id)`（校验/大写/合成 source:'搜索' item/回车触发）、`handleFile(file)`（大小校验→`detectFmt`→`FileReader`→合成 source:'上传' item→`renderUpload`；非允许类型/过大/失败具体提示+可重传）、`renderUpload(item)`（`addModel`+原子数>0+`applyStyle/zoomTo/renderInfo`）、`ensureSource()`、`render()` 的 dispatch 分支（sdf/pdbId/text）；接入 T1 的搜索/上传/文件框事件 | T1 | P0 |
| **T3** | 拾取标注（PICK-1） | `js/mol3d.js` | `onPick(atom,shape)`（按 `pickOn/measureOn` 分派）、`handlePick(atom)`（残基 vs 原子判定→黄色 overlay 球+标签→`overlay.pick`）、`clearPick()`、`addOverlaySphere/addOverlayLabel` 封装（写入 `overlay` 桶，含 `isLabel`） | T1 | P0 |
| **T4** | 测量（MEAS-1） | `js/mol3d.js` | `addMeasurement(atom)`（`measureAtoms.push`）、`drawMeasurement()`（2/3/4 点→距离/角度/二面角 + 白线 + 拾取点序号标签 + 数值标签→`overlay.measure`）、`clearMeasure()`（复位 `measureAtoms`） | T1, T3 | P0 |
| **T5** | 氢键 + 接触（HBOND-1 / HBOND-2） | `js/mol3d.js`, `tools/qa_mol3d_verify.cjs`(纯函数) | `Geom.findHBonds(model)`（D-A≤3.5 & 角≥120°）、`Geom.findContacts(model)`（重原子无键且 ≤4.0 Å，按原子数设上限避免大结构卡顿）、`computeHBonds()`（青虚线）、`computeContacts()`（灰虚线）、`toggleHBond/Contact` 即时绘/删、加载成功后若开则重算；纯函数挂到 `BioMol3D._internal` | T1 | P0(HBOND-1)/P1(HBOND-2) |
| **T6** | 信息面板来源/文件名 + 切换清理（INFO-1 / CLEAN-1） | `js/mol3d.js` | `renderInfo(item,stats)` 新增「来源」行（预设/搜索/上传）与「文件名」行（仅上传），`cid/pdbId` 缺失跳过外链；`clearAnalysisOverlays()` 在 `render()` 顶部调用（复位状态位叠加态+精准 remove 全部 overlay） | T1, T2 | P0(INFO-1)/P1(CLEAN-1) |
| **T7** | 样式微调（少量 CSS） | `css/style.css` | `.mol-pdb-input` 尺寸/`max-width`/聚焦态；`.mol-bar-sep` 竖线分隔；分析组 toggle 在 ≤920px 与 ≤420px 优雅换行/压缩；保持 tokens 零硬编码 | T1 | P1 |
| **T8** | 验证与回归 | `tools/qa_mol3d_verify.cjs` | Node 桩 require `js/mol3d.js`：断言 `_internal.detectFmt/dist3/angleDeg/findHBonds/findContacts` 正确性；DATA 长度 28；mode 位默认 false；**3Dmol click 回调签名探测**（全局 `on('click')` 是否 `(atom,shape)`、未 `setClickable` 是否可拾取、atom 字段 `serial/elem/x/y/z/resi/resn/chain` 是否齐备；若不可靠给出 `setClickable({},true,cb)` 降级路径验证）；附手动 QA 清单 | T1–T7 | P2 |

**合并到 ≤5 任务映射（如需严格合规）**
`T1`→M1；`T2+T3+T4`(加载+拾取+测量，共享 overlay/click 基建)→M2；`T5`(氢键/接触)→M3；`T6+T7`(信息/清理+样式)→M4；`T8`(验证)→M5。

### 8. 共享知识（跨文件约定）

| 约定 | 规则 |
|---|---|
| **色值（十六进制数字，3Dmol 用 `0xRRGGBB`）** | 拾取高亮 `0xFFD400`（亮黄）/ 测量线 `0xFFFFFF`（白）/ 氢键 `0x00C2D1`（青）/ 接触 `0x9AA0A6`（灰）。CSS 侧按钮高亮走 `.mol-btn[aria-pressed="true"]`（已用 `--accent-weak/--accent/--accent-ink`，零硬编码）。 |
| **overlay 注册表** | `overlay = { pick:[], measure:[], hbond:[], contact:[] }`；每个元素 `{ isLabel:Boolean, obj }`（`viewer.addLine/addSphere` 返回 shape→`isLabel:false`；`viewer.addLabel` 返回 label→`isLabel:true`）。移除时 `isLabel? viewer.removeLabel(o) : viewer.removeShape(o)`，若方法缺失回退 `removeAllShapes()+removeAllLabels()`。 |
| **toggle 状态位命名** | `pickOn / measureOn / hbondOn / contactOn`；按钮 `aria-pressed="true"` 高亮、`"false"` 常态。 |
| **坐标取模型坐标** | 一律用 `atom.x/.y/.z`（模型坐标，非旋转后屏幕坐标）；测量/标注/氢键/接触均落在模型坐标 → 随结构旋转自动跟随，旋转缩放不重绘。 |
| **拾取回调参数** | `viewer.on('click', cb)` → `cb(atom, shape)`；`atom` 为 3Dmol atom 对象或 `null`（点空白），`shape` 为点中 overlay 或 `null`。点中原子时只用 `atom` 分支。 |
| **线/球/标签封装** | 统一 `addOverlayLine(start,end,color,{dashed,linewidth})`、`addOverlaySphere(center,radius,color,opacity)`、`addOverlayLabel(text,pos,color)` 三个薄封装，负责写入 `overlay` 对应桶，便于精准 remove。 |
| **氢键/接触计算上限** | `findHBonds` 对 donor-H / acceptor 双循环（数量可控）；`findContacts` 仅对重原子且结构原子数 `≤ CONTACT_ATOM_LIMIT`（建议 1500）才计算，超出则 `showMsg` 提示「结构较大，跳过接触展示」并跳过。 |
| **上传校验（LOAD-2X）** | `FILE_MAX_BYTES`（建议 20MB）超限拒绝；`detectFmt` 非 `.pdb/.sdf/.mol2` 拒绝；`addModel` 后 `selectedAtoms({}).length===0` 视为解析失败并给出具体原因；上传按钮常驻以便重新上传。 |
| **离线（OFFLINE-1）** | 28 预设（内嵌 SDF）+ 上传全程 0 网络；仅 PDB 搜索走 `download`；断网时上传/预设照常，搜索走现有 `pdbFail` 空 model 分支。 |
| **不可调用 `viewer.clear()` 的地方** | 仅 `renderSdf/renderPdb/renderUpload/cancelLoad` 与 `clearAnalysisOverlays` 的兜底可清；**`applyStyle` 与样式切换路径严禁 `clear()`/`removeAllShapes()`**，否则会误删标注/测量/氢键/接触 overlay**。 |

### 9. 任务依赖图（Mermaid graph）

```mermaid
graph TD
  T1[T1 基础设施<br/>状态位+overlay注册表+工具栏骨架+文件框+全局click]
  T2[T2 加载<br/>loadPdbId/handleFile/renderUpload]
  T3[T3 拾取标注<br/>onPick/handlePick/clearPick]
  T4[T4 测量<br/>addMeasurement/drawMeasurement]
  T5[T5 氢键+接触<br/>findHBonds/findContacts]
  T6[T6 信息面板来源/文件名 + 切换清理]
  T7[T7 样式微调 CSS]
  T8[T8 验证与回归<br/>qa_mol3d_verify.cjs]

  T1 --> T2
  T1 --> T3
  T1 --> T4
  T1 --> T5
  T1 --> T6
  T1 --> T7
  T3 --> T4
  T2 --> T6
  T1 --> T8
  T2 --> T8
  T3 --> T8
  T4 --> T8
  T5 --> T8
  T6 --> T8
  T7 --> T8

  classDef p0 fill:var(--green-soft),stroke:var(--green),color:#0a5;
  classDef p1 fill:var(--info-weak),stroke:var(--info),color:#036;
  classDef p2 fill:var(--gray-weak),stroke:var(--gray),color:#444;
  class T1,T2,T3,T4 p0;
  class T5,T6,T7 p1;
  class T8 p2;
```

> 注：`--green-soft` 等为本仓 `tokens.css` 变量名占位；Mermaid 渲染时若不支持 CSS 变量回退为默认色块即可。

---

## 附：关键风险验证（PRD §待明确 8）

> **核心风险：3Dmol 2.5.5 点击拾取 API 验证。** 以下为设计结论 + 验证清单，由 T8 实机/桩验证。

1. **全局 click 回调签名**：3Dmol 的 `viewer.on('click', cb)` 注册的是**全局**点击回调，实测签名应为 `cb(atom, shape)`——点中原子时 `atom` 为 atom 对象、`shape` 为 `null`；点中我们自己的 overlay 时 `atom` 为 `null`、`shape` 为对应 shape；点空白两者皆 `null`。**设计按 `(atom, shape)` 双参实现**：`if(!atom) return;`（忽略点空白/点 overlay），仅用 `atom` 分支。
2. **是否需要先 `setClickable` 才能拾取**：全局 `on('click')` 对**任意已建模原子**默认可触发，无需 `setClickable`；`setClickable(selection, true, cb)` 仅用于「某选择集的专属回调」。**降级方案**：若某浏览器/版本下全局 click 对原子不可靠（实测 `atom` 恒为 `null`），则改用 `viewer.setClickable({}, true, onPick)`（空选择=全部原子）绑定逐原子回调，签名同为 `(atom, shape)`。T8 须对两种路径都做存在性验证。
3. **atom 对象字段**：拾取到的 atom 应具备 `serial / elem / x / y / z / resi(Number) / resn(String) / chain(String) / atom(原子名) / hetflag / bonds(相邻原子数组)`。小分子（SDF）通常无 `resi/resn/chain` → 判为「原子拾取」；大分子有 → 判为「残基拾取」。T8 桩需断言这些字段在 `selectedAtoms` 返回对象上齐备。
4. **`removeAllShapes()` vs `clear()` 差异（确保切换结构只清 shapes 不丢模型、重排样式不误删测量/标注）**：
   - `viewer.removeAllShapes()`：**只删 shapes**（line/sphere/arrow/cylinder 等），**不删 labels、不删 models、不删 surfaces**。
   - `viewer.removeAllLabels()`：**只删 labels**。
   - `viewer.clear()`：**全清**——models + shapes + labels + surfaces（即「整个场景重置」）。现有 `renderSdf/renderPdb/renderUpload/cancelLoad` 均先 `viewer.clear()` 再重建 model，因此**切换结构时 overlay 会被 `clear()` 自动清空**（满足 CLEAN-1）。
   - **结论**：① 切换结构 = `clearAnalysisOverlays()`（复位 JS 注册表）+ `viewer.clear()`（清场景），双保险；② 单类清除（清除标注/测量/关氢键/接触）= 仅遍历对应 `overlay` 桶做 `removeShape/removeLabel`，**绝不动 `clear()`**；③ `applyStyle()` 只 `setStyle` + `removeAllSurfaces()`，**不删 overlay**，故重排表示法/配色时标注/测量/氢键/接触完整保留。

---

## 附：关键片段示意（非完整代码，供工程师落地）

**T1 · buildBar 新增两组（节选）**
```js
// g0 加载组（最左）
const g0 = mk('div', 'mol-bar-group');
pdbInput = document.createElement('input');
pdbInput.type = 'text'; pdbInput.placeholder = 'PDB ID'; pdbInput.maxLength = 4;
pdbInput.className = 'mol-pdb-input'; pdbInput.setAttribute('aria-label', 'PDB ID 搜索');
g0.appendChild(pdbInput);
g0.appendChild(mkBtn('搜索', '按 4 位 PDB ID 从 RCSB 加载', function(){ loadPdbId(pdbInput.value); }));
const uploadBtn = mkBtn('上传', '上传 .pdb/.sdf/.mol2 文件', function(){ if(fileInputEl) fileInputEl.click(); });
g0.appendChild(uploadBtn);
barEl.appendChild(g0);
// … g1 表示法 / g2 配色 / g3 视角 保持 …
// g4 分析组（视角组右侧）
const g4 = mk('div', 'mol-bar-group');
const sep = mk('span','mol-bar-sep'); g4.appendChild(sep);
pickBtn = mkToggle('拾取', '点击原子/残基高亮标注', togglePick);
measBtn = mkToggle('测量', '点 2/3/4 原子测距/角/二面角', toggleMeasure);
hbBtn  = mkToggle('氢键', '显示氢键（青色虚线）', toggleHBond);
ctBtn  = mkToggle('接触', '显示近距接触（灰色虚线）', toggleContact);
g4.appendChild(pickBtn); g4.appendChild(measBtn); g4.appendChild(hbBtn); g4.appendChild(ctBtn);
g4.appendChild(mkBtn('清除', '清除标注与测量', function(){ clearPick(); clearMeasure(); }));
barEl.appendChild(g4);
ensureFileInput();
```

**T2 · render dispatch + renderUpload（节选）**
```js
function render(item) {
  if (!item) return;
  clearAnalysisOverlays();          // CLEAN-1：先清叠加态与 overlay
  ensureSource(item);              // preset → source='预设'
  loadToken++; curItem = item;
  if (item.kind !== lastKind) { /* 既有默认值重置 */ }
  syncControls(); renderInfo(item, null);
  if (!libReady()) { /* 既有等待逻辑 */ return; }
  if (item.sdf) renderSdf(item);
  else if (item.pdbId) renderPdb(item);     // 搜索走 download
  else if (item.text) renderUpload(item);   // 上传走 addModel
}
function renderUpload(item) {
  if (!ensureViewer()) { failNoViewer(); return; }
  try {
    viewer.clear();
    if (typeof viewer.removeAllSurfaces === 'function') viewer.removeAllSurfaces();
    viewer.addModel(item.text, item.fmt);
    const m = viewer.getModel(0);
    const atoms = m && m.selectedAtoms ? m.selectedAtoms({}) : [];
    if (!atoms || atoms.length === 0) { showMsg('文件解析失败：未得到任何原子，请确认格式。', 'err'); return; }
    const st = applyStyle();
    doResize(); viewer.zoomTo(); viewer.render();
    if (hbondOn) computeHBonds(); if (contactOn) computeContacts();
    renderInfo(item, st);
    showMsgAutoHide('已加载本地文件 ' + item.fileName + '（' + atoms.length + ' 个原子）。');
  } catch (e) { showMsg('本地文件渲染出错：' + errText(e), 'err'); }
}
```

**T3 · handlePick（节选）**
```js
function handlePick(atom) {
  if (!atom) return;
  let pos, text;
  if (typeof atom.resi === 'number' && atom.chain) {         // 残基
    const res = viewer.getModel(0).selectedAtoms({ resi: atom.resi, chain: atom.chain }) || [];
    let cx=0, cy=0, cz=0; res.forEach(function(a){ cx+=a.x; cy+=a.y; cz+=a.z; });
    const n = res.length || 1; pos = { x:cx/n, y:cy/n, z:cz/n };
    text = (atom.resn||'') + ' ' + atom.resi + ' · 链 ' + atom.chain;
  } else {                                                    // 原子
    pos = { x: atom.x, y: atom.y, z: atom.z };
    text = atom.elem + ' (' + atom.x.toFixed(2) + ', ' + atom.y.toFixed(2) + ', ' + atom.z.toFixed(2) + ')';
  }
  overlay.pick.push(addOverlaySphere(pos, 0.5, C_PICK, 0.9));
  overlay.pick.push(addOverlayLabel(text, pos, C_PICK));
  viewer.render();
}
```

**T5 · Geom.findHBonds（节选，纯函数供 QA）**
```js
function findHBonds(model, opts) {
  opts = opts || {};
  const maxD = opts.maxD || 3.5, minAng = opts.minAng || 120;
  const atoms = model.selectedAtoms ? model.selectedAtoms({}) : [];
  const donorsH = [], accepts = [];
  atoms.forEach(function(a){
    if (a.elem === 'H' && a.bonds) {
      const d = a.bonds.find(function(b){ return b.elem === 'N' || b.elem === 'O'; });
      if (d) donorsH.push({ d: d, h: a });
    }
    if (a.elem === 'O' || a.elem === 'N' || a.elem === 'S') accepts.push(a);
  });
  const out = [];
  donorsH.forEach(function(dh){
    accepts.forEach(function(ac){
      if (ac === dh.d || ac === dh.h) return;
      const dist = dist3(dh.d, ac);
      if (dist > maxD) return;
      const ang = angleDeg(dh.d, dh.h, ac);
      if (ang >= minAng) out.push({ d: dh.d, h: dh.h, a: ac, dist: dist, angle: ang });
    });
  });
  return out;
}
```

— 3D 板块升级架构方案完 —
