#!/usr/bin/env node
/**
 * 视觉规范 codemod — 把源码对齐 DESIGN.md 的硬性条款。
 *
 * 覆盖:
 *   ① font-black → font-bold            (字重只用 400/500/600/700,见 DESIGN.md §3)
 *   ② 白字 → neutral-0                   (落在会翻转的 token 面上,暗色模式看不见)
 *   ③ transition-all → 显式属性          (DESIGN.md §8 禁令)
 *   ④ 编号小标题去号                     (visual-design 禁令「01 Discover / 02 Explore」)
 *
 * 用法:
 *   node scripts/migrate-visual-rules.mjs           # dry-run,只报告
 *   node scripts/migrate-visual-rules.mjs --apply   # 落盘
 *   node scripts/migrate-visual-rules.mjs --check   # 有残留就 exit 1(CI 用)
 *
 * 幂等:重复执行不会二次改动。
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SRC = path.join(ROOT, 'src');
const APPLY = process.argv.includes('--apply');
const CHECK = process.argv.includes('--check');

/** 白字白边改成 neutral-0 的文件清单 —— 这些文件里白字都落在 bg-neutral-8/9/95 这类会翻转的 token 面上 */
const INVERTING_SURFACE_FILES = [
  'routes/SearchPage.tsx',
  'components/CommandPalette.tsx',
  'components/Layout.tsx',
  'features/ai-courses/AssessmentPanel.tsx',
  'features/courses/CourseDetailPage.tsx',
  'features/degrees/DegreeDetailPage.tsx',
  'features/degrees/DegreeListPage.tsx',
  'features/enterprise/EnterprisePage.tsx',
  'features/hackathons/AnnouncementList.tsx',
  'features/hackathons/HackathonDetailPage.tsx',
  'features/hackathons/HackathonListPage.tsx',
  'features/hackathons/RegistrationFlow.tsx',
  'features/misc/ErrorShell.tsx',
  'features/profile/ProfilePage.tsx',
  'features/admin/AdminBadgesPage.tsx',
  'features/admin/AdminCoursesPage.tsx',
  'features/admin/AdminDegreesPage.tsx',
  'features/admin/AdminEnterprisePage.tsx',
  'features/admin/AdminInstructorsPage.tsx',
  'features/admin/AdminReviewsPage.tsx',
  'features/admin/AdminUsersPage.tsx',
  'features/admin/hackathons/RegistrationFormBuilder.tsx',
];

/** 例外:白字压在真正的彩色渐变/图片上,不随主题翻转,必须留白 */
const KEEP_WHITE_FILES = [
  'features/dashboard/certificates/CertificatesPage.tsx',
  'features/dashboard/PlatformLearningContainer.tsx',
  'features/home/HomePage.tsx',
  'features/ai-courses/AiCourseHubPage.tsx',
  'features/admin/AdminAiPage.tsx',
  'features/admin/AdminInstructorsPage.tsx',
  'features/admin/hackathons/ui.tsx',
];

/** 编号小标题 → 去掉编号前缀(visual-design 禁令) */
const NUMBERED_EYEBROW_FIXES = [
  ["'/ 01 Method'", "'Method'"],
  ["'/ 02 Cases'", "'Cases'"],
  ["'/ 03 Inquiry'", "'Inquiry'"],
  ["'/ 01 个人服务'", "'个人服务'"],
  ["'/ 02 学习活动'", "'学习活动'"],
  ["'/ 03 学习进度'", "'学习进度'"],
  ["'/ 04 我的徽章'", "'我的徽章'"],
  ["'/ 02 Nano Degrees'", "'Nano Degrees'"],
  ["'01 / Description'", "'Description'"],
  ["'02 / Rules'", "'Rules'"],
];

/** 圆角收敛:卡片 / 面板 / 浮层一律 12px(DESIGN.md §6) */
const RADIUS_RULES = [
  [/\brounded-(2xl|3xl|xl)\b/g, 'rounded-lg'],
  [/\brounded-(t|b|l|r|tl|tr|br|bl)-(2xl|3xl|xl)\b/g, (m) => m.replace(/-(2xl|3xl|xl)\b/, '-lg')],
];

/** transition-all → 显式属性(按上下文精确指定) */const TRANSITION_FIXES = [
  // 折叠 hero:动的是 max-height + opacity
  ['features/enterprise/EnterprisePage.tsx', 'overflow-hidden transition-all duration-300 ease-out', 'overflow-hidden transition-[max-height,opacity] duration-300 ease-out'],
  ['features/hackathons/HackathonListPage.tsx', 'overflow-hidden transition-all duration-300 ease-out', 'overflow-hidden transition-[max-height,opacity] duration-300 ease-out'],
  ['features/courses/CourseListPage.tsx', 'bg-neutral-50 transition-all duration-300 ease-out', 'bg-neutral-50 transition-[max-height,opacity] duration-300 ease-out'],
  ['features/home/HomePage.tsx', "'relative transition-all duration-300 ease-out'", "'relative transition-[max-height,opacity] duration-300 ease-out'"],
  // 进度条:动的是 width
  ['components/admin/FileUploadButton.tsx', 'h-full bg-neutral-900 transition-all', 'h-full bg-neutral-900 transition-[width]'],
  ['features/admin/AdminUsersPage.tsx', 'h-full bg-neutral-900 transition-all', 'h-full bg-neutral-900 transition-[width]'],
  ['features/ai-courses/AiCourseHubPage.tsx', 'h-full rounded-full bg-neutral-950 transition-all', 'h-full rounded-full bg-neutral-950 transition-[width]'],
  ['features/profile/ProfilePage.tsx', 'h-full bg-neutral-900 transition-all duration-700', 'h-full bg-neutral-900 transition-[width] duration-700'],
  ['features/dashboard/DashboardLayout.tsx', 'h-full bg-neutral-900 transition-all', 'h-full bg-neutral-900 transition-[width]'],
  ['features/ai-courses/AiCoursePlanPage.tsx', 'h-full rounded-full bg-neutral-950 transition-all duration-500', 'h-full rounded-full bg-neutral-950 transition-[width] duration-500'],
  ['features/dashboard/PlatformLearningContainer.tsx', 'h-full bg-neutral-900 transition-all', 'h-full bg-neutral-900 transition-[width]'],
  // 环形进度:动的是 stroke-dashoffset
  ['components/ProgressRing.tsx', 'className="transition-all duration-700 ease-out"', 'className="transition-[stroke-dashoffset] duration-700 ease-out"'],
  // 其余只改颜色
  ['components/auth/AuthShell.tsx', 'text-sm font-medium transition-all duration-150 text-center', 'text-sm font-medium transition-colors duration-150 text-center'],
  ['components/auth/ProviderButtons.tsx', "'transition-all duration-150'", "'transition-colors duration-150'"],
  ['components/ui/Button.tsx', "'transition-all duration-150 select-none whitespace-nowrap '", "'transition-colors duration-150 select-none whitespace-nowrap '"],
  // 悬浮按钮:去掉 hover 位移(hover 只改颜色),并去掉渐变
  ['components/Layout.tsx', 'rounded-full bg-neutral-900 text-neutral-0 transition-all hover:scale-105 hover:bg-neutral-800 md:flex z-40', 'rounded-md bg-neutral-900 text-neutral-0 transition-colors hover:bg-neutral-800 md:flex z-40'],
  ['features/dashboard/PlatformLearningContainer.tsx', 'rounded-full bg-gradient-to-br from-neutral-900 to-neutral-800 text-white transition-all hover:scale-105 md:flex xl:hidden', 'rounded-md bg-neutral-900 text-neutral-0 transition-colors hover:bg-neutral-800 md:flex xl:hidden'],
  // 文档注释里的写法说明同步
  ['hooks/useCollapsibleHero.ts', "transition-all duration-300 ease-out", "transition-[max-height,opacity] duration-300 ease-out"],
];

function walk(dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === 'node_modules') continue;
      walk(full, out);
    } else if (/\.tsx?$/.test(entry.name)) {
      out.push(full);
    }
  }
  return out;
}

const rel = (p) => path.relative(SRC, p).split(path.sep).join('/');

const files = walk(SRC);
let total = 0;
const changed = [];
const residual = [];

for (const file of files) {
  const original = fs.readFileSync(file, 'utf8');
  const r = rel(file);
  let src = original;
  let n = 0;

  // ① font-black → font-bold
  n += (src.match(/\bfont-black\b/g) || []).length;
  src = src.replace(/\bfont-black\b/g, 'font-bold');

  // ② 白字 / 白边 → neutral-0(只在确认落在会翻转 token 面的文件里)
  const keepWhite = KEEP_WHITE_FILES.includes(r);
  const invert = INVERTING_SURFACE_FILES.includes(r);
  if (invert && !keepWhite) {
    // 只替换没有被 dark: 前缀包住的那些(带 dark: 的本来就该是白字)
    const before = src;
    src = src.replace(/(?<!dark:)\btext-white(?=\/|\s|"|')/g, 'text-neutral-0');
    src = src.replace(/(?<!dark:)\bborder-white(?=\/|\s|"|')/g, 'border-neutral-0');
    if (src !== before) n += (before.match(/(?<!dark:)\b(?:text|border)-white(?=\/|\s|"|')/g) || []).length;
  }

  // ③ transition-all → 显式属性
  for (const [f, from, to] of TRANSITION_FIXES) {
    if (f !== r) continue;
    if (!src.includes(from)) continue;
    const count = src.split(from).length - 1;
    src = src.split(from).join(to);
    n += count;
  }

  // ④ 编号小标题去号
  for (const [from, to] of NUMBERED_EYEBROW_FIXES) {
    if (!src.includes(from)) continue;
    const count = src.split(from).length - 1;
    src = src.split(from).join(to);
    n += count;
  }

  // ⑤ 圆角收敛:卡片/面板/浮层统一 12px
  for (const [re, to] of RADIUS_RULES) {
    const hits = src.match(re);
    if (!hits) continue;
    n += hits.length;
    src = src.replace(re, to);
  }

  if (src !== original) {
    total += n;
    changed.push({ r, n });
    if (APPLY) fs.writeFileSync(file, src, 'utf8');
  }
}

// 残留检查
for (const file of files) {
  const src = fs.readFileSync(file, 'utf8');
  const r = rel(file);
  const hits = [];
  if (/\bfont-black\b/.test(src)) hits.push('font-black');
  if (/\btransition-all\b/.test(src) && !r.startsWith('routes/design-system')) hits.push('transition-all');
  if (/\bshadow-glow\b/.test(src)) hits.push('shadow-glow');
  if (/\btransition: all\b/.test(src)) hits.push('transition:all');
  if (hits.length) residual.push(`${r}: ${hits.join(', ')}`);
}

console.log(`\n[visual-rules] ${APPLY ? 'APPLY' : CHECK ? 'CHECK' : 'DRY-RUN'} — ${total} 处替换 / ${changed.length} 个文件`);
for (const c of changed.sort((a, b) => b.n - a.n).slice(0, 20)) {
  console.log(`  ${String(c.n).padStart(4)}  ${c.r}`);
}
if (changed.length > 20) console.log(`  ... 其余 ${changed.length - 20} 个文件`);

if (residual.length) {
  console.log('\n残留:');
  for (const r of residual) console.log(`  - ${r}`);
}
if (CHECK && residual.length) process.exit(1);
if (!APPLY && !CHECK) console.log('\n(加 --apply 落盘)');
