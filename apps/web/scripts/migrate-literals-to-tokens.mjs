#!/usr/bin/env node
/**
 * migrate-literals-to-tokens.mjs — 把 white / black 字面量收口成会随主题翻转的 token
 *
 * 为什么需要(2026-11-14 视觉审计):
 *   把硬编码 hex 换成 token 之后,暗色模式下出现了新的对比度事故 ——
 *   `bg-neutral-900 text-white`:暗色下 neutral-900 翻成浅色(#F5F4F0),
 *   而 text-white 还是白字 ⇒ 浅底白字,按钮上的字直接看不见。
 *
 * 规则:
 *   ① bg-white        → bg-neutral-0        (全局:白底翻成暗底)
 *   ② text-white      → text-neutral-0      (仅当同一段 class 里有 bg-neutral-9xx 反色底)
 *   ③ 彩色底(bg-danger-500 等)上的白字保持 text-white —— 白字在红/绿/金底上是对的,
 *      翻了反而看不清
 *   ④ 图片/视频遮罩上的白字(没有 neutral-9xx 底的)保持 text-white —— 照片上永远是白字
 *
 * 用法: node scripts/migrate-literals-to-tokens.mjs [--apply] [--check]
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SRC = process.env.SP_SRC ? path.resolve(process.env.SP_SRC) : path.resolve(__dirname, '../src');
const APPLY = process.argv.includes('--apply');
const CHECK = process.argv.includes('--check');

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

/**
 * 反色底:在这类底上,白字必须跟着翻转
 * 注意:neutral-950 是「墨面」token,两个主题都是最深(#131210 / #0d0c0a),
 * 不翻转 —— 它的白字用 text-ink-fg,由 migrate-ink-surface.mjs 处理。
 */
const INVERTED_BG = /bg-neutral-(?:900|800)(?![\w-])/;

const stats = { whiteBg: 0, whiteText: 0, keptColored: 0, keptOverlay: 0 };
const changed = [];

for (const file of walk(SRC)) {
  const original = fs.readFileSync(file, 'utf8');
  let src = original;

  // 逐个字符串字面量处理(覆盖 className="..." / cn('...', ...) / {'...'} 各种写法)
  src = src.replace(/(['"`])((?:\\.|(?!\1)[\s\S])*?)\1/g, (m, q, body) => {
    if (!body.includes('white')) return m;
    let out = body;

    // ① bg-white → bg-neutral-0(保留 /NN 透明度后缀)
    out = out.replace(/\bbg-white(?=\/|\s|$)/g, () => {
      stats.whiteBg++;
      return 'bg-neutral-0';
    });

    // ② 反色底上的白字 → text-neutral-0(保留 /NN)
    if (INVERTED_BG.test(out)) {
      out = out.replace(/\btext-white(?=\/|\s|$)/g, () => {
        stats.whiteText++;
        return 'text-neutral-0';
      });
    } else if (/text-white/.test(out)) {
      // ③ / ④:彩色底或图片遮罩 —— 保持白字
      if (/bg-(?:brand|success|warning|danger|info|xp|cert)-/.test(out)) stats.keptColored++;
      else stats.keptOverlay++;
    }

    return out === body ? m : q + out + q;
  });

  if (src !== original) {
    changed.push(path.relative(SRC, file));
    if (APPLY) fs.writeFileSync(file, src, 'utf8');
  }
}

console.log(`mode: ${CHECK ? 'check' : APPLY ? 'apply' : 'dry-run'}`);
console.log(`changed files : ${changed.length}`);
console.log(`bg-white  → bg-neutral-0   : ${stats.whiteBg}`);
console.log(`text-white → text-neutral-0 : ${stats.whiteText}`);
console.log(`kept (彩色底上的白字)      : ${stats.keptColored}`);
console.log(`kept (图片遮罩上的白字)    : ${stats.keptOverlay}`);

if (CHECK) {
  // 检查还有没有没翻转的反色底 + 白字组合
  const bad = [];
  for (const file of walk(SRC)) {
    const src = fs.readFileSync(file, 'utf8');
    for (const m of src.matchAll(/(['"`])((?:\\.|(?!\1)[\s\S])*?)\1/g)) {
      const body = m[2];
      if (INVERTED_BG.test(body) && /text-white(?=\/|\s|$)/.test(body)) {
        bad.push(`${path.relative(SRC, file)} :: ${body.slice(0, 100)}`);
      }
    }
  }
  if (bad.length) {
    console.log(`\n仍有「反色底 + text-white」组合 (${bad.length}):`);
    bad.forEach((b) => console.log('  ' + b));
    process.exit(1);
  }
  console.log('\n反色底 + 白字残留: 无 ✅');
}
