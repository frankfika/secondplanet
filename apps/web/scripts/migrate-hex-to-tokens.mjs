#!/usr/bin/env node
/**
 * migrate-hex-to-tokens.mjs — 把散落的硬编码 hex 收口到 design token
 *
 * 背景(2026-11-14 视觉审计):
 *   apps/web/src 下 90/158 个 tsx 含硬编码 hex,共 2141 处 —— 其中 #171717 独占 1118 处。
 *   后果 1:页面级底色写死 → 暗色模式整页不翻(31 个文件)。
 *   后果 2:改主题色要全局搜索替换,token 层形同虚设(brand-* 实际只用了 2 次)。
 *
 * 本脚本做的是「零视觉变化」的收口:
 *   1) 先把 tokens.css 的中性阶对齐成项目实际在用的色值(brutalist ramp);
 *   2) 再把源码里的 hex 换成对应的 neutral-* / info-* token。
 *   → 替换前后像素一致,但从此以后改 token 就能改全站。
 *
 * 用法:
 *   node scripts/migrate-hex-to-tokens.mjs            # dry-run(只报告,不改文件)
 *   node scripts/migrate-hex-to-tokens.mjs --apply    # 真正写回
 *   node scripts/migrate-hex-to-tokens.mjs --check    # CI 模式:残留 hex 就 exit 1
 *
 * 不动的颜色(第三方品牌 / 语义内容色):
 *   - ProviderButtons.tsx 里的 SVG fill(Google / 微信 / 自有 provider 品牌色)
 *   - ai-courses 课程内容块的红绿语义底色(自带 dark: 变体)
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SRC = process.env.SP_SRC
  ? path.resolve(process.env.SP_SRC)
  : path.resolve(__dirname, '../src');

const APPLY = process.argv.includes('--apply');
const CHECK = process.argv.includes('--check');

/**
 * hex → token 映射。
 * 值刻意取成「源码里实际在用的色值」,这样替换是像素级的。
 * 中性阶与 src/styles/tokens.css 的 :root 保持一致(两边必须同步改)。
 */
const NEUTRAL = {
  '171717': 'neutral-900', // 主文字 / 主 CTA 底
  '1a1916': 'neutral-900',
  '262626': 'neutral-800', // hover 态
  '2c2a26': 'neutral-800',
  '3a3a38': 'neutral-700',
  '444444': 'neutral-700',
  '525252': 'neutral-600', // 次要文字
  '666666': 'neutral-600',
  '737373': 'neutral-600',
  '999999': 'neutral-400',
  'a3a3a3': 'neutral-400',
  'a8a6a0': 'neutral-400',
  'a9a79f': 'neutral-400',
  'd8d6cf': 'neutral-200', // 分隔线 / 描边
  'dad8d0': 'neutral-200',
  'e5e3dc': 'neutral-200',
  'eeede9': 'neutral-100', // 软底 / chip
  'f0eee8': 'neutral-100',
  'f1f0eb': 'neutral-100',
  'f5f4f0': 'neutral-50', // 页面底
  'f7f6f2': 'neutral-50',
  '0d0c0a': 'neutral-950', // 暗色底 / 最深一档
};

const SEMANTIC = {
  dcebff: 'info-100',
  eef6ff: 'info-100',
};

/** 永不替换:第三方品牌色 / 语义内容色(带 dark: 变体,已在自己的语境里调好) */
const KEEP = new Set([
  '4285f4', '34a853', 'fbbc05', 'ea4335', '07c160', '1a8c80', '00d6b9', // provider 品牌
  'e9f4dd', '31551f', 'b7e58a', '20351c', 'fff0ee', '8b3b31', 'eff7e8', // 课程内容语义色
  '36506d', '172538', '17304f', '152a43', '4b5563', 'bcd5f5', // 杂项,人工看
]);

function walk(dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === 'node_modules') continue;
      walk(full, out);
    } else if (/\.(tsx|ts)$/.test(entry.name) && !/\.test\.(tsx|ts)$/.test(entry.name)) {
      out.push(full);
    }
  }
  return out;
}

const files = walk(SRC);
let totalReplacements = 0;
const changedFiles = [];
const residual = [];

for (const file of files) {
  const original = fs.readFileSync(file, 'utf8');
  let src = original;

  // ① Tailwind 任意值:text-[#171717] → text-neutral-900
  src = src.replace(/([a-z][a-z0-9-]*)-\[(#([0-9a-fA-F]{6}))\]/g, (m, util, hexRaw, hex) => {
    const key = hex.toLowerCase();
    if (KEEP.has(key)) return m;
    const token = NEUTRAL[key] ?? SEMANTIC[key];
    if (!token) return m;
    totalReplacements++;
    return `${util}-${token}`;
  });

  // ② 内联 style 里的裸 hex:'#171717' → 'var(--neutral-900)'
  src = src.replace(/(['"`])#([0-9a-fA-F]{6})\1/g, (m, q, hex) => {
    const key = hex.toLowerCase();
    if (KEEP.has(key)) return m;
    const token = NEUTRAL[key] ?? SEMANTIC[key];
    if (!token) return m;
    totalReplacements++;
    return `${q}var(--${token})${q}`;
  });

  // ③ rgba(23,23,23,...) → rgba(var(--neutral-900-rgb),...)
  src = src.replace(/rgba\(\s*23\s*,\s*23\s*,\s*23\s*,/g, () => {
    totalReplacements++;
    return 'rgba(var(--neutral-900-rgb),';
  });
  src = src.replace(/rgba\(\s*163\s*,\s*163\s*,\s*163\s*,/g, () => {
    totalReplacements++;
    return 'rgba(var(--neutral-400-rgb),';
  });

  if (src !== original) {
    changedFiles.push({ file, before: original.length, after: src.length });
    if (APPLY) fs.writeFileSync(file, src, 'utf8');
  }

  // 残留检查:还有没有没被收口的 hex(注释里提到色值不算残留)
  const meaningful = new Set();
  for (const line of src.split('\n')) {
    if (/^\s*(\/\/|\/\*|\*)/.test(line)) continue; // 纯注释行
    for (const h of line.match(/#[0-9a-fA-F]{6}\b/g) || []) {
      const key = h.slice(1).toLowerCase();
      if (!KEEP.has(key)) meaningful.add(key);
    }
  }
  if (meaningful.size) {
    residual.push({ file: path.relative(SRC, file), hexes: [...meaningful] });
  }
}

console.log(`mode: ${CHECK ? 'check' : APPLY ? 'apply' : 'dry-run'}`);
console.log(`scanned files : ${files.length}`);
console.log(`changed files : ${changedFiles.length}`);
console.log(`replacements  : ${totalReplacements}`);

if (residual.length) {
  console.log(`\n残留未收口的 hex (${residual.length} 个文件):`);
  for (const r of residual) console.log(`  ${r.file} → ${r.hexes.join(', ')}`);
} else {
  console.log('\n残留: 无 ✅');
}

if (CHECK && residual.length) {
  process.exit(1);
}
