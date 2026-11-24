#!/usr/bin/env node
/**
 * migrate-ink-surface.mjs — 按「表面类型」收口白字/黑字。
 *
 * 背景:暗色模式下有两种完全不同的表面,文字处理必须不一样 ——
 *
 *   ① 墨面 bg-neutral-950 —— **两个主题都是最深**(#131210 / #0d0c0a),
 *      文字必须恒亮 → text-ink-fg / border-ink-fg。
 *      搞错就会变成「黑底黑字」。
 *
 *   ② 翻转面 bg-neutral-900 / bg-neutral-800 —— 暗色下会翻成浅色,
 *      文字必须跟着翻 → text-neutral-0 / border-neutral-0。
 *      搞错就会变成「浅底白字」。
 *
 *   ③ 其他(bg-white 已迁走、图片遮罩、彩色底)—— 白字保持不动。
 *
 * 用法:
 *   node scripts/migrate-ink-surface.mjs            # dry-run
 *   node scripts/migrate-ink-surface.mjs --apply
 *   node scripts/migrate-ink-surface.mjs --check    # 有违规就 exit 1
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SRC = process.env.SP_SRC ? path.resolve(process.env.SP_SRC) : path.resolve(__dirname, '../src');
const APPLY = process.argv.includes('--apply');
const CHECK = process.argv.includes('--check');

/** 墨面:两主题都最深 */
const INK_BG = /bg-neutral-950(?![\w-])/;
/** 翻转面:暗色下会翻浅 */
const INVERTED_BG = /bg-neutral-(?:900|800)(?![\w-])/;
/** 暗色模式下变成「浅面」的底 —— 压上去的字必须是深色 */
const DARK_LIGHT_BG = /dark:bg-neutral-(?:900|800)(?![\w-])/;
/** 暗色模式下仍是「深面」的底 —— 压上去的字必须是浅色 */
const DARK_DARK_BG = /dark:bg-neutral-(?:950|100|50|0)(?![\w-])/;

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

/** 处理一个 class 字符串 */
function fixBody(body) {
  let out = body;
  if (INK_BG.test(out)) {
    // 墨面:恒亮文字 + 恒亮描边
    out = out.replace(/\btext-white(?=\/|\s|$)/g, 'text-ink-fg');
    out = out.replace(/\bborder-white(?=\/|\s|$)/g, 'border-ink-fg');
    // 只有在没有浅色底同屏时,才把 neutral-0 文字也换成 ink-fg
    if (!/bg-neutral-0(?![\w-])/.test(out)) {
      out = out.replace(/\btext-neutral-0(?=\/|\s|$)/g, 'text-ink-fg');
      out = out.replace(/\bborder-neutral-0(?=\/|\s|$)/g, 'border-ink-fg');
    }
  } else if (INVERTED_BG.test(out)) {
    // 翻转面:文字跟着翻
    out = out.replace(/\btext-white(?=\/|\s|$)/g, 'text-neutral-0');
    out = out.replace(/\bborder-white(?=\/|\s|$)/g, 'border-neutral-0');
  }

  // 暗色档文字必须与暗色底的反差匹配:
  //   浅面(900/800)上不能压 700/800/900 这种亮字 → 换成墨色
  //   深面(950/100/50/0)上不能压 100~500 这种暗字 → 换成 neutral-600
  if (DARK_LIGHT_BG.test(out)) {
    out = out.replace(/\bdark:text-neutral-(?:700|800|900)(?![\w-])/g, 'dark:text-neutral-950');
  } else if (DARK_DARK_BG.test(out)) {
    out = out.replace(/\bdark:text-neutral-(?:100|200|300|400|500)(?![\w-])/g, 'dark:text-neutral-600');
  }
  return out;
}

let changed = 0;
const files = [];
for (const file of walk(SRC)) {
  const original = fs.readFileSync(file, 'utf8');
  const src = original.replace(/(['"`])((?:\\.|(?!\1)[\s\S])*?)\1/g, (m, q, body) => {
    if (!/white|neutral-0/.test(body)) return m;
    const out = fixBody(body);
    return out === body ? m : q + out + q;
  });
  if (src !== original) {
    changed++;
    files.push(path.relative(SRC, file));
    if (APPLY) fs.writeFileSync(file, src, 'utf8');
  }
}

console.log(`mode: ${CHECK ? 'check' : APPLY ? 'apply' : 'dry-run'}`);
console.log(`changed files : ${changed}`);
for (const f of files.slice(0, 25)) console.log('  ' + f);
if (files.length > 25) console.log(`  ... 其余 ${files.length - 25} 个文件`);

if (CHECK) {
  const bad = [];
  for (const file of walk(SRC)) {
    const src = fs.readFileSync(file, 'utf8');
    for (const m of src.matchAll(/(['"`])((?:\\.|(?!\1)[\s\S])*?)\1/g)) {
      const body = m[2];
      const inkBad = INK_BG.test(body) && /\b(?:text|border)-white(?=\/|\s|$)/.test(body);
      const inkBad2 = INK_BG.test(body) && /\b(?:text|border)-neutral-0(?=\/|\s|$)/.test(body) && !/bg-neutral-0(?![\w-])/.test(body);
      const invBad = !INK_BG.test(body) && INVERTED_BG.test(body) && /\b(?:text|border)-white(?=\/|\s|$)/.test(body);
      if (inkBad || inkBad2 || invBad) bad.push(`${path.relative(SRC, file)} :: ${body.slice(0, 110)}`);
    }
  }
  if (bad.length) {
    console.log(`\n表面/文字不匹配 (${bad.length}):`);
    bad.forEach((b) => console.log('  ' + b));
    process.exit(1);
  }
  console.log('\n表面与文字 token 匹配: 无违规 ✅');
}
