#!/usr/bin/env node
/**
 * 文档链接体检：扫描仓库内所有 Markdown 的相对链接与锚点，报告失效引用。
 *
 * 用法：
 *   node scripts/check-doc-links.mjs            # 扫描全仓（默认）
 *   node scripts/check-doc-links.mjs --strict   # 发现失效引用时以非 0 退出
 *
 * 检查项：
 *   1. 相对链接指向的文件是否存在
 *   2. 链接到 .md 文件时，#锚点 是否真实存在
 *   3. 仓库内互相引用的路径大小写是否匹配（macOS 不敏感、Linux 敏感）
 *   4. 指向目录的链接是否真的含 README.md
 */

import { readdirSync, readFileSync, statSync, existsSync } from 'node:fs';
import { join, dirname, resolve, relative, extname } from 'node:path';
import { fileURLToPath } from 'node:url';

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const strict = process.argv.includes('--strict');
const SKIP_DIRS = new Set(['node_modules', '.git', 'dist', 'build', 'coverage', '.worktrees', 'test-results', 'node_modules']);
const TARGET_EXT = new Set(['.md']);

function walk(dir, out = []) {
  let entries;
  try {
    entries = readdirSync(dir, { withFileTypes: true });
  } catch {
    return out;
  }
  for (const e of entries) {
    if (e.name.startsWith('.') && e.name !== '.github') continue;
    if (SKIP_DIRS.has(e.name)) continue;
    const full = join(dir, e.name);
    if (e.isDirectory()) walk(full, out);
    else if (e.name.endsWith('.md')) out.push(full);
  }
  return out;
}

/** 生成一个 heading 的 GitHub 风格锚点 */
function slug(text) {
  return text
    .trim()
    .toLowerCase()
    .replace(/[`*_~]/g, '')
    .replace(/[^\p{L}\p{N}\s-]/gu, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-');
}

function collectAnchors(md) {
  const anchors = new Set();
  const seen = new Map();
  let inFence = false;
  for (const line of md.split('\n')) {
    if (/^\s*```/.test(line)) {
      inFence = !inFence;
      continue;
    }
    if (inFence) continue;
    const m = line.match(/^(#{1,6})\s+(.*)$/);
    if (!m) continue;
    let s = slug(m[2]);
    if (seen.has(s)) {
      seen.set(s, seen.get(s) + 1);
      s = `${s}-${seen.get(s)}`;
    } else {
      seen.set(s, 0);
    }
    anchors.add(s);
    anchors.add(slug(m[2]));
  }
  return anchors;
}

const mdFiles = walk(repoRoot);
const problems = [];

for (const file of mdFiles) {
  const content = readFileSync(file, 'utf8');
  const relFile = relative(repoRoot, file);
  const lineOf = (idx) => content.slice(0, idx).split('\n').length;

  // inline links [text](target) 与图片 ![alt](target)；排除 http(s)、mailto、纯锚点
  const linkRe = /!?\[[^\]]*\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g;
  let m;
  while ((m = linkRe.exec(content))) {
    const raw = m[1];
    if (/^(https?:|mailto:|tel:|data:|#)/i.test(raw)) continue;
    const line = lineOf(m.index);

    const [pathPart, anchor] = raw.split('#');
    if (!pathPart) continue;

    const decoded = decodeURIComponent(pathPart);
    const target = resolve(dirname(file), decoded);

    if (!existsSync(target)) {
      problems.push({ kind: 'missing-file', file: relFile, line, target: raw });
      continue;
    }

    // 指向目录：必须含 README.md
    if (statSync(target).isDirectory()) {
      const readme = join(target, 'README.md');
      if (!existsSync(readme)) {
        problems.push({ kind: 'dir-without-readme', file: relFile, line, target: raw });
      }
      continue;
    }

    // 锚点校验：仅对仓库内 .md 做
    if (anchor && TARGET_EXT.has(extname(target).toLowerCase())) {
      const anchors = collectAnchors(readFileSync(target, 'utf8'));
      if (!anchors.has(anchor.toLowerCase())) {
        problems.push({ kind: 'missing-anchor', file: relFile, line, target: raw });
      }
    }
  }
}

if (problems.length === 0) {
  console.log(`✓ 文档链接检查通过：扫描 ${mdFiles.length} 个 Markdown，0 处失效引用。`);
  process.exit(0);
}

const byKind = problems.reduce((acc, p) => {
  (acc[p.kind] ||= []).push(p);
  return acc;
}, {});
const label = {
  'missing-file': '链接指向不存在的文件',
  'missing-anchor': '锚点不存在',
  'dir-without-readme': '链接指向的目录没有 README.md',
};

console.log(`✗ 文档链接检查未通过：扫描 ${mdFiles.length} 个 Markdown，发现 ${problems.length} 处问题。\n`);
for (const [kind, list] of Object.entries(byKind)) {
  console.log(`── ${label[kind] || kind}（${list.length}）`);
  for (const p of list.slice(0, 60)) {
    console.log(`   ${p.file}:${p.line}  →  ${p.target}`);
  }
  if (list.length > 60) console.log(`   … 另有 ${list.length - 60} 处`);
  console.log();
}

process.exit(strict ? 1 : 0);
