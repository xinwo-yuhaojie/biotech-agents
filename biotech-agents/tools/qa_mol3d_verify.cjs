#!/usr/bin/env node
'use strict';
/**
 * tools/qa_mol3d_verify.cjs
 * ===========================================================================
 * 3D 板块升级（T1–T8）离线 Node 侧 QA —— jsdom-free 轻量桩
 *
 * 目标：在不依赖浏览器 / WebGL 的前提下，对 mol3d.js 中的「纯函数」与导出契约做
 *       断言式单测，覆盖 PRD 编号 LOAD-1/2、PICK-1、MEAS-1、HBOND-1/2、INFO-1、
 *       OFFLINE-1、CLEAN-1 中可被纯函数覆盖的部分。
 *
 * 运行：node tools/qa_mol3d_verify.cjs
 * 退出：全部断言通过 process.exit(0)；任一失败 process.exit(1)。
 *
 * ---------------------------------------------------------------------------
 * 手动 QA 清单（沙箱无 WebGL，无法跑真实交互，需人工在浏览器中逐项确认）：
 *   [LOAD-1] PDB ID 搜索：输入 1CRN 点「搜索」→ 从 RCSB 加载并显示；
 *            输入 1crn / 1c / abc / 空 → 提示「4 位字母或数字」且不崩溃。
 *   [LOAD-2] 本地上传：点「上传」选 .pdb/.sdf/.mol2 → 离线解析并显示；
 *            选 .txt/超大文件/损坏文件 → 具体提示且「上传」按钮常驻可重传。
 *   [PICK-1] 拾取标注：开「拾取」→ 点大分子残基（黄半透明球于质心 + 标签）
 *            与点小分子原子（黄球于坐标 + 坐标标签）；点空白无变化。
 *   [MEAS-1] 测量：开「测量」→ 依次点 2/3/4 原子 → 白线 + 距离 / 角度 / 二面角标签。
 *   [HBOND-1] 氢键：开「氢键」→ 大分子出现青色虚线（D···A）及距离标签。
 *   [HBOND-2] 接触：开「接触」→ 灰色虚线（重原子近距、无键关系）；超大结构提示跳过。
 *   [INFO-1] 信息面板：预设项显示「来源：预设」；搜索项「来源：搜索」；
 *            上传项「来源：上传」+「文件名」行；cid/pdbId 缺失时无空外链。
 *   [OFFLINE-1] 断网：预设（内嵌 SDF）+ 上传全程 0 网络可用；仅 PDB 搜索走 download。
 *   [CLEAN-1] 切换清理：切到另一结构时，标注/测量/氢键/接触 overlay 与 toggle 状态全部复位。
 *   [叠加]    pick/measure/hbond/contact 四个开关可任意叠加、互不互斥；
 *            改表示法/配色（applyStyle）不会抹掉已绘的 overlay。
 * ===========================================================================
 */

/* ---------- 轻量桩：window / document / $3Dmol（仅保证 mol3d.js 可被 require） ---------- */
function fakeNode() {
  return {
    appendChild() {}, removeChild() {}, addEventListener() {},
    setAttribute() {}, getAttribute() { return ''; }, click() {},
    style: {}, classList: { add() {}, remove() {} },
    querySelector() { return null; }, querySelectorAll() { return []; },
    files: [], value: '', hidden: false, textContent: '', innerHTML: ''
  };
}
global.window = {
  matchMedia() { return { matches: false }; },
  performance: { now() { return Date.now(); } },
  setTimeout() { return 0; }, clearTimeout() {},
  setInterval() { return 0; }, clearInterval() {},
  addEventListener() {}, location: { protocol: 'http:' }
};
global.document = {
  getElementById() { return null; },
  createElement() { return fakeNode(); },
  querySelector() { return fakeNode(); },
  addEventListener() {},
  documentElement: { getAttribute() { return ''; } }
};
global.$3Dmol = { createViewer() { return {}; }, download() {} };

/* ---------- 引入被测模块（IIFE 执行后挂载 window.BioMol3D） ---------- */
require('../js/mol3d.js');
const BioMol3D = global.window.BioMol3D;
const I = BioMol3D && BioMol3D._internal;

/* ---------- 断言框架 ---------- */
let pass = 0, fail = 0;
function ok(cond, name) {
  if (cond) { pass++; console.log('  ✓ ' + name); }
  else { fail++; console.log('  ✗ ' + name); }
}
function close(a, b, tol) { return Math.abs(a - b) <= (tol == null ? 1e-6 : tol); }

/* ===================================================================== */
console.log('\n[1] 导出契约');
ok(!!BioMol3D, 'window.BioMol3D 已导出');
ok(!!I, 'BioMol3D._internal 已导出（纯函数挂点）');
ok(BioMol3D && Array.isArray(BioMol3D.DATA), 'BioMol3D.DATA 为数组');
ok(BioMol3D && typeof BioMol3D.init === 'function', 'BioMol3D.init 存在');
ok(BioMol3D && typeof BioMol3D.resize === 'function', 'BioMol3D.resize 存在');

console.log('\n[2] DATA 数据完整性（28 项，未改动既有数据）');
ok(BioMol3D.DATA.length === 28, 'BioMol3D.DATA.length === 28（实际 ' + BioMol3D.DATA.length + '）');
ok(BioMol3D.DATA.filter(function (d) { return d.kind === 'sdf'; }).length === 15,
  '小分子（内嵌 SDF）共 15 项');
ok(BioMol3D.DATA.filter(function (d) { return d.kind === 'pdb'; }).length === 13,
  '大分子（PDB）共 13 项');

console.log('\n[3] detectFmt 扩展名识别');
ok(I.detectFmt('a.pdb') === 'pdb', "detectFmt('a.pdb') === 'pdb'");
ok(I.detectFmt('b.sdf') === 'sdf', "detectFmt('b.sdf') === 'sdf'");
ok(I.detectFmt('c.mol2') === 'mol2', "detectFmt('c.mol2') === 'mol2'");
ok(I.detectFmt('d.txt') === null, "detectFmt('d.txt') === null（非允许类型）");
ok(I.detectFmt('E.PDB') === 'pdb', "detectFmt('E.PDB') === 'pdb'（大小写不敏感）");
ok(I.detectFmt('') === null, "detectFmt('') === null");

console.log('\n[4] 纯几何函数');
ok(I.dist3({ x: 0, y: 0, z: 0 }, { x: 3, y: 4, z: 0 }) === 5,
  'dist3((0,0,0),(3,4,0)) === 5');
ok(close(I.angleDeg({ x: 0, y: 0, z: 0 }, { x: 1, y: 0, z: 0 }, { x: 0, y: 1, z: 0 }), 45, 1e-6),
  'angleDeg((0,0,0),(1,0,0),(0,1,0)) ≈ 45°（实际 ' +
  I.angleDeg({ x: 0, y: 0, z: 0 }, { x: 1, y: 0, z: 0 }, { x: 0, y: 1, z: 0 }).toFixed(3) + '°）');
const dih = I.dihedralDeg({ x: 0, y: 0, z: 0 }, { x: 1, y: 0, z: 0 }, { x: 1, y: 1, z: 0 }, { x: 2, y: 1, z: 0 });
ok(close(dih, 180, 1e-6) || close(dih, 0, 1e-6),
  'dihedralDeg 平面构型 ≈ 180° 或 0°（实际 ' + dih.toFixed(3) + '°）');
// 退化情形：向量零长应返回 0 而非 NaN
ok(I.angleDeg({ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 0 }, { x: 1, y: 0, z: 0 }) === 0,
  'angleDeg 零向量退化返回 0（不抛错 / 不 NaN）');

/* ---------- 构造假 model（atom.bonds 存原子 index，符合 3Dmol 实测行为） ---------- */
console.log('\n[5] findHBonds 过滤逻辑（D-A≤3.5Å 且 D-H-A 角≥120°）');
const hbondModel = {
  selectedAtoms() {
    return [
      { index: 0, elem: 'N', x: 0, y: 0, z: 0, bonds: [1] },       // 供体 D
      { index: 1, elem: 'H', x: 0, y: 0, z: 1, bonds: [0] },       // 与 N 成键的 H
      { index: 2, elem: 'O', x: 0, y: 0, z: 2.5, bonds: [] },      // 受体 A（dist 2.5≤3.5，角 180°）
      { index: 3, elem: 'O', x: 100, y: 0, z: 0, bonds: [] }        // 远处受体（dist>3.5，应被滤掉）
    ];
  }
};
const hb = I.findHBonds(hbondModel);
ok(hb.length === 1, '找到 1 条氢键（远处 O 被距离阈值滤除，实际 ' + hb.length + '）');
ok(hb.length === 1 && close(hb[0].dist, 2.5, 1e-9), '氢键 D-A 距离 = 2.5 Å');
ok(hb.length === 1 && close(hb[0].angle, 180, 1e-9), '氢键 D-H-A 角度 = 180°');

// 无供体情形：H 只与 C 成键 → 不应产生氢键
const noDonor = {
  selectedAtoms() {
    return [
      { index: 0, elem: 'C', x: 0, y: 0, z: 0, bonds: [1] },
      { index: 1, elem: 'H', x: 0, y: 0, z: 1, bonds: [0] },
      { index: 2, elem: 'O', x: 0, y: 0, z: 2, bonds: [] }
    ];
  }
};
ok(I.findHBonds(noDonor).length === 0, 'H 仅与 C 成键 → 0 条氢键（无供体）');

// 角度阈值：D-H-A 角过小（<120°）应被滤除
const lowAngle = {
  selectedAtoms() {
    return [
      { index: 0, elem: 'N', x: 0, y: 0, z: 0, bonds: [1] },
      { index: 1, elem: 'H', x: 0, y: 0, z: 1, bonds: [0] },
      { index: 2, elem: 'O', x: 0.9, y: 0, z: 1, bonds: [] }   // N-H-O 几乎共线反向，角≈180 实际这里角度小
    ];
  }
};
// 重新构造一个明确小角：O 放在 H 正前方（与 N 同侧），使 N-H-O 角很小
const lowAngle2 = {
  selectedAtoms() {
    return [
      { index: 0, elem: 'N', x: 0, y: 0, z: 0, bonds: [1] },
      { index: 1, elem: 'H', x: 0, y: 0, z: 1, bonds: [0] },
      { index: 2, elem: 'O', x: 0, y: 0, z: 0.2, bonds: [] }   // O 在 N 与 H 之间，角≈0°
    ];
  }
};
ok(I.findHBonds(lowAngle2).length === 0, 'D-H-A 角过小（≈0°<120°）→ 0 条氢键');

console.log('\n[6] findContacts 过滤逻辑（仅重原子 / 无键关系 / ≤4.0Å / 原子数上限）');
const contactModel = {
  selectedAtoms() {
    return [
      { index: 0, elem: 'C', x: 0, y: 0, z: 0, bonds: [1] },
      { index: 1, elem: 'C', x: 1.0, y: 0, z: 0, bonds: [0] },   // 与 0 成键 → 应排除
      { index: 2, elem: 'O', x: 3.0, y: 0, z: 0, bonds: [] },     // 距 0 为 3.0、距 1 为 2.0 → 两对接触
      { index: 3, elem: 'S', x: 10, y: 0, z: 0, bonds: [] }       // 远处 → 无接触
    ];
  }
};
const ct = I.findContacts(contactModel);
ok(ct.length === 2, '得到 2 对接触（成键的 C-C 对已排除，远处 S 已排除，实际 ' + ct.length + '）');

// 原子数上限：超过 CONTACT_ATOM_LIMIT(1500) → 直接返回空并跳过
const many = [];
for (let i = 0; i < 1501; i++) many.push({ index: i, elem: 'C', x: i, y: 0, z: 0, bonds: [] });
const bigModel = { selectedAtoms() { return many; } };
ok(I.findContacts(bigModel).length === 0, '原子数 > 1500 → 跳过接触（返回空数组）');

console.log('\n[7] 模式位默认值（_internal.defaults 供断言）');
ok(I.defaults.pickOn === false, 'defaults.pickOn === false');
ok(I.defaults.measureOn === false, 'defaults.measureOn === false');
ok(I.defaults.hbondOn === false, 'defaults.hbondOn === false');
ok(I.defaults.contactOn === false, 'defaults.contactOn === false');

/* ---------- 增量：兼容分支与退化情形（不改动业务代码，仅强化既有断言） ---------- */
console.log('\n[8] 增量：bonds 兼容分支 + 退化情形');
// 工程师声明 atom.bonds 是 index 数组「且已兼容 bond 为 atom 对象」——锁定兼容分支
// 注：真实 3Dmol 的 bond 对象为完整 atom（含坐标），此处用带坐标的 atom 对象模拟该分支
const hbondObjBonds = {
  selectedAtoms() {
    return [
      { index: 0, elem: 'N', x: 0, y: 0, z: 0 },
      { index: 1, elem: 'H', x: 0, y: 0, z: 1, bonds: [{ index: 0, elem: 'N', x: 0, y: 0, z: 0 }] },
      { index: 2, elem: 'O', x: 0, y: 0, z: 2.5, bonds: [] }
    ];
  }
};
ok(I.findHBonds(hbondObjBonds).length === 1, 'findHBonds 兼容 bonds 为 atom 对象 → 仍找到 1 条氢键');
// 空模型不崩溃（返回空数组）
ok(I.findHBonds({ selectedAtoms() { return []; } }).length === 0, 'findHBonds 空模型 → [] 不抛错');
ok(I.findContacts({ selectedAtoms() { return []; } }).length === 0, 'findContacts 空模型 → [] 不抛错');
// 角度已知值：直角（向量 (-1,0,0) 与 (0,1,0) 夹角 90°）
ok(close(I.angleDeg({ x: 0, y: 0, z: 0 }, { x: 1, y: 0, z: 0 }, { x: 1, y: 1, z: 0 }), 90, 1e-6),
  'angleDeg 直角构型 ≈ 90°（实际 ' +
  I.angleDeg({ x: 0, y: 0, z: 0 }, { x: 1, y: 0, z: 0 }, { x: 1, y: 1, z: 0 }).toFixed(3) + '°）');

/* ---------- 结果汇总 ---------- */
console.log('\n========================================');
console.log('PASS: ' + pass + '   FAIL: ' + fail);
if (fail === 0) {
  console.log('ALL GREEN ✅  mol3d.js 纯函数与导出契约全部通过。');
  console.log('备注：拾取/测量/氢键/接触的真实渲染需浏览器 WebGL，请用上方「手动 QA 清单」逐项验证。');
  process.exit(0);
} else {
  console.log('RED ❌  存在 ' + fail + ' 项失败，请修复后重跑。');
  process.exit(1);
}
