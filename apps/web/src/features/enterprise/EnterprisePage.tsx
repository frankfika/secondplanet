import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Seo } from '../../components/Seo';
import { useToast } from '../../components/auth/Toast';
import {
  Building2,
  ArrowUpRight,
  Check,
  Mail,
  Phone,
  User as UserIcon,
  Building,
  Target,
  Sparkles,
  Send,
  Zap,
  GraduationCap,
  Briefcase,
} from 'lucide-react';
import api from '../../lib/api';
import { useList, usePageSettings, useSiteSettings, useI18n, pickPage } from '../../lib/cms';
import { useCollapsibleHero } from '../../hooks/useCollapsibleHero';
import { cn } from '../../lib/cn';
import { useAuthStore } from '../../stores/authStore';

// CMS 表用 icon 字符串名（如 Target）表示图标，这里映射为组件。
const ICON_MAP: Record<string, React.ComponentType<{ className?: string }>> = {
  Target,
  GraduationCap,
  Briefcase,
};

// 复用 site/stats 的 KPI,4 个 slot 都从真实数据映射, 避免假数字
interface SiteStats {
  activeLearners: number;
  totalCourses: number;
  totalProjects: number;
  totalDegrees: number;
  activeHackathonCount: number;
  currentTermLabel: string;
}

function formatStatNumber(n: number | undefined | null): string {
  if (n == null) return '—';
  if (n >= 10000) {
    const v = n / 10000;
    return `${v >= 10 ? v.toFixed(0) : v.toFixed(1)}万`;
  }
  if (n >= 1000) {
    return n.toLocaleString('en-US');
  }
  return n.toString();
}

interface InquiryForm {
  name: string;
  email: string;
  company: string;
  teamSize: string;
  phone: string;
  topic: string;
  description: string;
}

const initialForm: InquiryForm = {
  name: '',
  email: '',
  company: '',
  teamSize: '1-10',
  phone: '',
  topic: '',
  description: '',
};

export function buildInquiryPrefill(
  search: URLSearchParams,
  user?: { name?: string; email?: string } | null,
): InquiryForm {
  return {
    ...initialForm,
    name: user?.name?.slice(0, 50) ?? '',
    email: user?.email?.slice(0, 100) ?? '',
    topic: (search.get('topic') ?? '').slice(0, 200),
    description: (search.get('description') ?? '').slice(0, 2000),
  };
}

export function EnterprisePage() {
  const [searchParams] = useSearchParams();
  const user = useAuthStore((state) => state.user);
  const [form, setForm] = useState<InquiryForm>(() => buildInquiryPrefill(searchParams, user));
  const [submitting, setSubmitting] = useState(false);
  const [success, setSuccess] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const { showToast } = useToast();

  // 公开站点统计(后端 GET /api/v1/site/stats 已就绪)
  const { data: stats } = useQuery({
    queryKey: ['site', 'stats'],
    queryFn: async () => {
      const { data } = await api.get<SiteStats>('/api/v1/site/stats');
      return data;
    },
    staleTime: 5 * 60_000,
    retry: 1,
  });

  // CMS-driven copy
  const { t } = useI18n();
  const { data: entPages } = usePageSettings('enterprise', [
    'hero.eyebrow', 'hero.headline', 'hero.sub', 'hero.cta_primary', 'hero.cta_secondary',
    'inquiry.eyebrow', 'inquiry.headline', 'inquiry.sub', 'inquiry.eyebrow.form',
    'method.eyebrow', 'method.headline',
    'cases.eyebrow', 'cases.headline', 'cases.tag', 'cases.eyebrow_us',
    'stat.active_learners', 'stat.total_courses', 'stat.total_projects', 'stat.total_degrees',
    'form.name', 'form.email', 'form.company', 'form.phone',
    'form.team_size', 'form.team_sizes', 'form.topic', 'form.description',
    'form.placeholder.topic', 'form.placeholder.description',
  ]);
  const { data: industriesData } = useList<{
    id: string; key: string; label: string; description?: string | null;
    methodology?: { num: string; icon: string; title: string; desc: string; bullets: string[] }[];
    isActive?: boolean; orderIndex: number;
  }>('industries');
  const { data: methodsData } = useList<{
    id: string; num: string; icon?: string; title: string; desc: string; bullets: string[];
    isActive?: boolean; orderIndex: number;
  }>('enterprise-methods');
  const { data: siteData } = useSiteSettings(['brand.company.addresses']);

  // 行业与方法论只来自后台 CMS 表；空表就显示空状态，不回退旧业务数据。
  const industries = (industriesData ?? [])
    .filter((i) => i.isActive !== false)
    .map((i) => ({ id: i.id, label: i.label, desc: i.description ?? '' }));

  // 把 3 步法拉成 list — icon 字段是字符串名,ICON_MAP 映射到 lucide-react component
  const methods = (methodsData ?? [])
    .filter((m) => m.isActive !== false)
    .map((m) => ({
      id: m.id,
      num: m.num,
      icon: ICON_MAP[m.icon as string] ?? Target,
      title: m.title,
      desc: m.desc,
      bullets: m.bullets ?? [],
    }));

  // 团队规模来自 page_settings.enterprise.form.team_sizes。
  const teamSizeSetting = entPages?.['form.team_sizes'];
  const teamSizes = Array.isArray(teamSizeSetting?.items)
    ? teamSizeSetting.items.filter((item: unknown): item is string => typeof item === 'string')
    : [];

  // Hero copy
  const heroEyebrow = pickPage(entPages, 'hero.eyebrow', 'zh-CN', t('enterprise.eyebrow.hero', '/ Enterprise Training'));
  const heroHeadline = pickPage(entPages, 'hero.headline', 'zh-CN', t('enterprise.headline.hero', 'Build\nYour\nAI Team.'));
  const heroSub = pickPage(entPages, 'hero.sub', 'zh-CN', t('enterprise.sub.hero', '1v1 咨询 + 定制化课程路径。从战略对齐到实战交付,我们与你的团队并肩作战,把 AI 真正变成生产力。'));
  const heroCtaPrimary = pickPage(entPages, 'hero.cta_primary', 'zh-CN', t('enterprise.cta.primary', 'Book 1v1 Consultation'));
  const heroCtaSecondary = pickPage(entPages, 'hero.cta_secondary', 'zh-CN', t('enterprise.cta.secondary', 'View Cases'));
  const heroLines = heroHeadline.split('\n');
  // 向下滚 → 收起顶部 hero, 向上滚 → 展开 (iOS Safari / Twitter 风格)
  const { ref: heroRef, isCollapsed } = useCollapsibleHero<HTMLElement>({ threshold: 120 });
  // Method copy
  const methodEyebrow = pickPage(entPages, 'method.eyebrow', 'zh-CN', t('enterprise.eyebrow.method', 'Method'));
  const methodHeadline = pickPage(entPages, 'method.headline', 'zh-CN', t('enterprise.headline.method', 'How We\nWork'));
  const methodLines = methodHeadline.split('\n');
  // Cases copy
  const casesEyebrow = pickPage(entPages, 'cases.eyebrow', 'zh-CN', t('enterprise.eyebrow.cases', 'Cases'));
  const casesHeadline = pickPage(entPages, 'cases.headline', 'zh-CN', t('enterprise.headline.cases', 'Trusted By'));
  const casesTag = pickPage(entPages, 'cases.tag', 'zh-CN', t('enterprise.cases.tag', '示例 · 行业范围'));
  const casesEyebrowUs = pickPage(entPages, 'cases.eyebrow_us', 'zh-CN', t('enterprise.cases.eyebrow_us', 'Industries We Serve'));
  // Inquiry copy
  const inquiryEyebrowFull = pickPage(entPages, 'inquiry.eyebrow', 'zh-CN', t('enterprise.eyebrow.inquiry', 'Get In Touch'));
  const inquiryHeadline = pickPage(entPages, 'inquiry.headline', 'zh-CN', t('enterprise.headline.inquiry', 'Start\nThe\nConversation'));
  const inquiryHeadlineLines = inquiryHeadline.split('\n');
  const inquirySub = pickPage(entPages, 'inquiry.sub', 'zh-CN', t('enterprise.inquiry.sub', '填写右侧表单,我们的解决方案顾问会在 1 个工作日内联系你,提供 1v1 定制咨询。'));
  // Address line — 没配 site_settings 时为空数组,不显示假地址
  const addressCities = (siteData?.['brand.company.addresses'] && Array.isArray(siteData['brand.company.addresses'])
    ? siteData['brand.company.addresses']
    : []) as string[];

  // 联系信息走 env 注入,没设时不显示该行(避免硬编码邮箱/电话)
  const enterpriseEmail =
    import.meta.env.VITE_PUBLIC_ENTERPRISE_EMAIL?.trim() ?? '';
  const enterprisePhone = import.meta.env.VITE_PUBLIC_ENTERPRISE_PHONE?.trim();

  // Stats 标签 (CMS 优先,i18n 兜底,空字符串兜底)
  const statActiveLearners = pickPage(entPages, 'stat.active_learners', 'zh-CN', t('company.stat.active_learners', ''));
  const statTotalCourses = pickPage(entPages, 'stat.total_courses', 'zh-CN', t('company.stat.total_courses', ''));
  const statTotalProjects = pickPage(entPages, 'stat.total_projects', 'zh-CN', t('company.stat.total_projects', ''));
  const statTotalDegrees = pickPage(entPages, 'stat.total_degrees', 'zh-CN', t('company.stat.total_degrees', ''));

  // 表单 label (CMS 优先,i18n 兜底,空字符串兜底)
  const labelName = pickPage(entPages, 'form.name', 'zh-CN', t('company.contact.field.name', ''));
  const labelEmail = pickPage(entPages, 'form.email', 'zh-CN', t('company.contact.field.email', ''));
  const labelCompany = pickPage(entPages, 'form.company', 'zh-CN', t('company.contact.field.company', ''));
  const labelPhone = pickPage(entPages, 'form.phone', 'zh-CN', t('company.contact.field.phone', ''));
  const labelTeamSize = pickPage(entPages, 'form.team_size', 'zh-CN', t('company.contact.field.team_size', ''));
  const labelTopic = pickPage(entPages, 'form.topic', 'zh-CN', t('company.contact.field.topic', ''));
  const labelDescription = pickPage(entPages, 'form.description', 'zh-CN', t('company.contact.field.description', ''));

  // 表单 placeholder
  const placeholderTopic = pickPage(entPages, 'form.placeholder.topic', 'zh-CN', t('company.contact.topic.placeholder', ''));
  const placeholderDescription = pickPage(entPages, 'form.placeholder.description', 'zh-CN', t('company.contact.form.desc', ''));

  // 表单 section eyebrow — 不要硬编码 "/ 03 Inquiry",由 CMS 配
  const formEyebrow = pickPage(entPages, 'inquiry.eyebrow.form', 'zh-CN', t('company.contact.form.eyebrow', '/ Inquiry'));

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    // 中文行内校验(报告 Round6: 空提交/非法邮箱原本直接打后端)
    const nextErrors: Record<string, string> = {};
    if (!form.name.trim()) nextErrors.name = '请填写联系人姓名';
    if (!form.email.trim()) nextErrors.email = '请填写工作邮箱';
    else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())) nextErrors.email = '请输入有效邮箱';
    if (!form.company.trim()) nextErrors.company = '请填写公司名称';
    if (!form.topic.trim()) nextErrors.topic = '请填写咨询主题';
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length) return;
    setSubmitting(true);
    try {
      await api.post('/api/v1/enterprise/inquiries', form);
      setSuccess(true);
      setForm(initialForm);
      setErrors({});
      showToast(t('company.contact.success', '已收到您的咨询,我们会尽快联系您'), 'success', 4000);
    } catch (err: any) {
      const msg = err?.response?.data?.message ?? t('company.contact.error', '提交失败，请稍后再试');
      // P0 (audit 2026-07-24): 改用 showToast 跟全项目一致, 弃 inline 红条
      showToast(msg, 'error', 4000);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="bg-neutral-50 text-neutral-900">
      <Seo
        title={heroHeadline.replace(/\n/g, ' ')}
        description={heroSub}
        path="/enterprise"
      />
      {/* ==================== HERO (FULL BLACK) ==================== */}
      {/* 向下滚 → 收起, 向上滚 → 展开 (iOS Safari / Twitter 风格) */}
      <section
        ref={heroRef}
        className={cn(
          'border-b border-neutral-900 bg-neutral-900 text-neutral-0 overflow-hidden transition-[max-height,opacity] duration-300 ease-out',
          isCollapsed ? 'max-h-0 opacity-0' : 'max-h-[1200px] opacity-100',
        )}
        aria-hidden={isCollapsed}
      >
        <div className="max-w-7xl mx-auto px-6 py-20 md:py-32">
          <div className="text-[10px] font-bold uppercase tracking-[0.3em] text-neutral-0/50 mb-4 flex items-center gap-2">
            <Building2 className="w-3.5 h-3.5" /> {heroEyebrow}
          </div>
          <h1 className="text-4xl md:text-5xl lg:text-6xl font-bold tracking-tighter uppercase leading-[0.95] mb-8">
            {heroLines[0] ?? heroHeadline}
            <br />
            {heroLines[1] ?? ''}
            <br />
            <span className="text-neutral-0/40">{heroLines[2] ?? ''}</span>
          </h1>
          <p className="text-neutral-0/60 text-lg md:text-xl leading-relaxed max-w-3xl mb-12">
            {heroSub}
          </p>
          <div className="flex flex-col sm:flex-row gap-4">
            <a
              href="#inquiry"
              className="inline-flex items-center justify-between gap-6 bg-neutral-0 text-neutral-900 px-6 py-5 font-bold uppercase tracking-wider text-sm hover:bg-neutral-100 transition-colors"
            >
              <span>{heroCtaPrimary}</span>
              <ArrowUpRight className="w-5 h-5" />
            </a>
            <a
              href="#cases"
              className="inline-flex items-center justify-between gap-6 border border-neutral-0/30 text-neutral-0 px-6 py-5 font-bold uppercase tracking-wider text-sm hover:bg-neutral-0/10 transition-colors"
            >
              <span>{heroCtaSecondary}</span>
              <ArrowUpRight className="w-5 h-5" />
            </a>
          </div>
        </div>
      </section>

      {/* ==================== STATS BAR (来自 GET /api/v1/site/stats) ====================
          原硬编码 "50+ Enterprise Clients / 10K+ Trained Engineers / 98% / 12+"
          没有任何后端 source-of-truth, 全部改为 SiteStats 真实 KPI + 重新映射标签:
            activeLearners   → 累计培训学员
            totalCourses     → 已上线系统化课程
            totalProjects    · 已交付实践项目
            totalDegrees     → 学位项目数
          加载中显示 '—' */}
      <section className="border-b border-neutral-900 bg-neutral-0">
        <div className="grid grid-cols-2 md:grid-cols-4">
          {[
            { num: formatStatNumber(stats?.activeLearners), label: statActiveLearners },
            { num: formatStatNumber(stats?.totalCourses), label: statTotalCourses },
            { num: formatStatNumber(stats?.totalProjects), label: statTotalProjects },
            { num: formatStatNumber(stats?.totalDegrees), label: statTotalDegrees },
          ].map((s, i) => (
            <div
              key={i}
              className={`p-8 md:p-10 ${i < 3 ? 'border-r border-neutral-900' : ''} ${
                i < 2 ? 'border-b md:border-b-0 border-neutral-900' : ''
              }`}
            >
              <div className="text-4xl md:text-5xl font-bold tracking-tighter mb-2">{s.num}</div>
              <div className="text-[10px] font-bold uppercase tracking-[0.2em] text-neutral-600">
                {s.label}
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* ==================== METHODOLOGY (3-STEP) ==================== */}
      <section className="border-b border-neutral-900">
        <div className="max-w-7xl mx-auto px-6 py-16 md:py-24">
          <div className="text-[10px] font-bold uppercase tracking-[0.3em] text-neutral-600 mb-3">
            {methodEyebrow}
          </div>
          <h2 className="text-4xl md:text-6xl font-bold tracking-tighter uppercase leading-none mb-12">
            {methodLines[0] ?? methodHeadline}
            <br />{methodLines[1] ?? ''}
          </h2>

          <div className="border-t border-l border-neutral-900">
            {methods.map(({ id, num, icon: Icon, title, desc, bullets }) => (
              <div
                key={id}
                className="grid grid-cols-1 md:grid-cols-12 border-b border-r border-neutral-900 hover:bg-neutral-100 transition-colors"
              >
                <div className="md:col-span-3 p-8 border-b md:border-b-0 md:border-r border-neutral-900 flex flex-col gap-4 justify-between">
                  <span className="text-[10px] font-bold uppercase tracking-[0.2em] text-neutral-400">
                    Step
                  </span>
                  <div className="flex items-end justify-between gap-2">
                    <span className="text-7xl font-bold tracking-tighter leading-[0.85] text-neutral-900">
                      {num}
                    </span>
                    <Icon className="w-7 h-7 text-neutral-900" />
                  </div>
                </div>
                <div className="md:col-span-5 p-8 border-b md:border-b-0 md:border-r border-neutral-900">
                  <h3 className="text-2xl font-bold tracking-tight mb-3">{title}</h3>
                  <p className="text-sm text-neutral-600 leading-relaxed">{desc}</p>
                </div>
                <div className="md:col-span-4 p-8 flex flex-col gap-2 justify-center">
                  {bullets.map((b, bulletIndex) => (
                    <div
                      key={`${bulletIndex}-${b}`}
                      className="flex items-center gap-2 text-[10px] font-bold uppercase tracking-widest text-neutral-900"
                    >
                      <Check className="w-3.5 h-3.5" /> {b}
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ==================== CASES (BENTO) ==================== */}
      <section id="cases" className="border-b border-neutral-900">
        <div className="max-w-7xl mx-auto px-6 py-16 md:py-24">
          <div className="flex items-end justify-between flex-wrap gap-4 mb-12">
            <div>
              <div className="text-[10px] font-bold uppercase tracking-[0.3em] text-neutral-600 mb-3">
                {casesEyebrow}
              </div>
              <h2 className="text-4xl md:text-6xl font-bold tracking-tighter uppercase leading-none">
                {casesHeadline}
              </h2>
            </div>
            <div className="flex flex-col items-end gap-2">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 border border-neutral-900 text-[10px] font-bold uppercase tracking-widest text-neutral-900">
                <span className="w-1.5 h-1.5 bg-neutral-900" />
                {casesTag}
              </span>
              <div className="text-[10px] font-bold uppercase tracking-widest text-neutral-600">
                {casesEyebrowUs}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-2 md:grid-cols-4 border-t border-l border-neutral-900">
            {industries.map(({ id, label, desc }) => (
              <div
                key={id}
                className="p-6 border-b border-r border-neutral-900 hover:bg-neutral-100 transition-colors"
              >
                <div className="text-base font-bold tracking-tight leading-tight mb-2">
                  {label}
                </div>
                <div className="text-xs text-neutral-600 leading-relaxed">{desc}</div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ==================== INQUIRY FORM (SPLIT) ==================== */}
      <section id="inquiry" className="border-b border-neutral-900 bg-neutral-900 text-neutral-0">
        <div className="grid grid-cols-1 lg:grid-cols-2">
          {/* Left: pitch */}
          <div className="p-10 md:p-16 lg:p-20 border-b lg:border-b-0 lg:border-r border-neutral-0/20 flex flex-col justify-center">
            <div className="inline-flex items-center gap-2 mb-8 w-fit">
              <span className="w-2 h-2 bg-neutral-0" />
              <span className="text-[10px] font-bold uppercase tracking-[0.3em] text-neutral-0/60">
                {inquiryEyebrowFull}
              </span>
            </div>
            <h2 className="break-words [overflow-wrap:anywhere] text-4xl sm:text-5xl md:text-7xl font-bold tracking-tighter uppercase leading-[0.95] mb-6">
              {inquiryHeadlineLines[0] ?? inquiryHeadline}
              <br />{inquiryHeadlineLines[1] ?? ''}
              <br />{inquiryHeadlineLines[2] ?? ''}
            </h2>
            <p className="text-neutral-0/60 text-lg leading-relaxed mb-10 max-w-md">
              {inquirySub}
            </p>

            <div className="space-y-4 border-t border-neutral-0/20 pt-8">
              {enterpriseEmail ? (
                <div className="flex items-center gap-4 text-sm font-medium text-neutral-0/70">
                  <Mail className="w-4 h-4 text-neutral-0/50" />
                  <a
                    href={`mailto:${enterpriseEmail}`}
                    className="hover:text-neutral-0 transition-colors underline underline-offset-4"
                  >
                    {enterpriseEmail}
                  </a>
                </div>
              ) : null}
              {enterprisePhone ? (
                <div className="flex items-center gap-4 text-sm font-medium text-neutral-0/70">
                  <Phone className="w-4 h-4 text-neutral-0/50" />
                  <span>{enterprisePhone}</span>
                </div>
              ) : (
                // env 未设时不展示电话行(原 "+86 400-xxx-xxxx" 是假数据)
                <div className="flex items-center gap-4 text-sm font-medium text-neutral-0/40 italic">
                  <Phone className="w-4 h-4 text-neutral-0/30" />
                  <span>{t('company.address.placeholder', '电话可通过邮件联系获取')}</span>
                </div>
              )}
              {addressCities.length > 0 ? (
                <div className="flex items-center gap-4 text-sm font-medium text-neutral-0/70">
                  <Building2 className="w-4 h-4 text-neutral-0/50" />
                  <span>SecondPlanet · {addressCities.join(' · ')}</span>
                </div>
              ) : null}
            </div>
          </div>

          {/* Right: form */}
          <div className="p-10 md:p-16 lg:p-20 bg-neutral-50 text-neutral-900">
            {success ? (
              <div className="flex flex-col items-center justify-center h-full text-center">
                <div className="w-16 h-16 bg-neutral-900 text-neutral-0 flex items-center justify-center mb-6">
                  <Check className="w-8 h-8" strokeWidth={3} />
                </div>
                <h3 className="text-3xl font-bold tracking-tighter mb-3 break-words">{t('company.contact.success.title', '收到!')}</h3>
                <p className="text-neutral-600 mb-8 max-w-md">
                  {t('company.contact.success.desc', '我们的解决方案顾问会在 1 个工作日内通过邮件或电话联系你。')}
                </p>
                <button
                  onClick={() => setSuccess(false)}
                  className="text-[10px] font-bold uppercase tracking-widest text-neutral-900 hover:underline"
                >
                  {t('company.contact.success.again', '再次提交 →')}
                </button>
              </div>
            ) : (
              <form onSubmit={handleSubmit} noValidate className="space-y-5">
                <div className="text-[10px] font-bold uppercase tracking-[0.3em] text-neutral-600 mb-6">
                  {formEyebrow}
                </div>
                <h3 className="text-3xl font-bold tracking-tighter mb-8 break-words">{t('company.contact.form.title', '告诉我们你的需求')}</h3>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <Field
                    label={labelName}
                    icon={UserIcon}
                    value={form.name}
                    onChange={(v) => { setForm({ ...form, name: v }); setErrors((er) => ({ ...er, name: '' })); }}
                    required
                    error={errors.name}
                  />
                  <Field
                    label={labelEmail}
                    icon={Mail}
                    type="email"
                    value={form.email}
                    onChange={(v) => { setForm({ ...form, email: v }); setErrors((er) => ({ ...er, email: '' })); }}
                    required
                    error={errors.email}
                  />
                  <Field
                    label={labelCompany}
                    icon={Building}
                    value={form.company}
                    onChange={(v) => { setForm({ ...form, company: v }); setErrors((er) => ({ ...er, company: '' })); }}
                    required
                    error={errors.company}
                  />
                  <Field
                    label={labelPhone}
                    icon={Phone}
                    value={form.phone}
                    onChange={(v) => setForm({ ...form, phone: v })}
                  />
                </div>

                <div>
                  <label className="text-[10px] font-bold uppercase tracking-[0.2em] text-neutral-600 mb-2 block">
                    {labelTeamSize}
                  </label>
                  <div className="flex flex-wrap border border-neutral-900">
                    {teamSizes.map((size, i) => (
                      <button
                        key={`${i}-${size}`}
                        type="button"
                        onClick={() => setForm({ ...form, teamSize: size })}
                        className={`px-4 py-2 text-xs font-bold uppercase tracking-widest transition-colors ${
                          form.teamSize === size
                            ? 'bg-neutral-900 text-neutral-0'
                            : 'bg-neutral-0 text-neutral-900 hover:bg-neutral-100'
                        } ${i < teamSizes.length - 1 ? 'border-r border-neutral-900' : ''}`}
                      >
                        {size}
                      </button>
                    ))}
                  </div>
                </div>

                <Field
                  label={labelTopic}
                  icon={Zap}
                  value={form.topic}
                  onChange={(v) => { setForm({ ...form, topic: v }); setErrors((er) => ({ ...er, topic: '' })); }}
                  placeholder={placeholderTopic}
                  required
                  error={errors.topic}
                />

                <div>
                  <label className="text-[10px] font-bold uppercase tracking-[0.2em] text-neutral-600 mb-2 block">
                    {labelDescription}
                  </label>
                  <textarea
                    value={form.description}
                    onChange={(e) => setForm({ ...form, description: e.target.value })}
                    rows={4}
                    placeholder={placeholderDescription}
                    className="w-full px-4 py-3 bg-neutral-0 border border-neutral-900 text-sm focus:outline-none focus:bg-neutral-100 focus:ring-2 focus:ring-neutral-900 transition-colors resize-none"
                  />
                </div>

                {/* P0 (audit 2026-07-24): 错误改走 showToast (上方), 删 inline 红条 */}
                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full inline-flex items-center justify-between gap-6 bg-neutral-900 text-neutral-0 px-6 py-5 font-bold uppercase tracking-wider text-sm hover:bg-neutral-800 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  <span>{submitting ? t('company.contact.submitting', '提交中...') : t('company.contact.submit', '提交咨询')}</span>
                  <Send className="w-5 h-5" />
                </button>

                <div className="text-[10px] font-bold uppercase tracking-widest text-neutral-600 flex items-center gap-2">
                  <Sparkles className="w-3 h-3" /> {t('company.contact.prefill.supported', 'AI Pre-fill supported in admin')}
                </div>
              </form>
            )}
          </div>
        </div>
      </section>
    </div>
  );
}

function Field({
  label,
  icon: Icon,
  value,
  onChange,
  type = 'text',
  placeholder,
  required,
  error,
}: {
  label: string;
  icon: React.ElementType;
  value: string;
  onChange: (v: string) => void;
  type?: string;
  placeholder?: string;
  required?: boolean;
  error?: string;
}) {
  return (
    <div>
      <label className="text-[10px] font-bold uppercase tracking-[0.2em] text-neutral-600 mb-2 flex items-center gap-1.5">
        <Icon className="w-3 h-3" /> {label}
        {required && <span className="text-red-600">*</span>}
      </label>
      <input
        type={type}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        required={required}
        aria-invalid={!!error}
        className="w-full px-4 py-3 bg-neutral-0 border border-neutral-900 text-sm focus:outline-none focus:bg-neutral-100 focus:ring-2 focus:ring-neutral-900 transition-colors aria-[invalid=true]:border-red-700"
      />
      {error && <p role="alert" className="mt-1 text-xs text-red-700">{error}</p>}
    </div>
  );
}
