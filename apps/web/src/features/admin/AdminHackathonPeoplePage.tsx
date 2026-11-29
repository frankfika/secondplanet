/** 活动报名、邀请统计与参赛作品管理。 */
import { useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, Download, FileText, ListChecks, UserPlus } from 'lucide-react';
import { hackathonsApi } from '../../lib/hackathonsApi';
import { Tabs, TabPanel } from '../../components/ui/Tabs';
import { Button } from '../../components/ui/Button';
import { useToast } from '../../components/auth/Toast';
import { QueryErrorState } from '../../components/QueryErrorState';
import { AdminPageHeader } from './components/AdminForm';
import { RegistrationsPanel } from './hackathons/RegistrationsPanel';
import { InvitationRecords } from './hackathons/InvitationRecords';
import { SubmissionsPanel } from './hackathons/SubmissionsPanel';

const PEOPLE_TABS = [
  { key: 'registrations', label: '报名人员', icon: ListChecks },
  { key: 'invitations', label: '邀请统计', icon: UserPlus },
  { key: 'submissions', label: '参赛作品', icon: FileText },
] as const;
type PeopleTab = (typeof PEOPLE_TABS)[number]['key'];

/** 文件名非法字符: / \ : * ? " < > | 以及控制字符 */
const ILLEGAL_FILENAME_CHARS = /[\\/:*?"<>|\u0000-\u001f]/g;

/** 活动标题 → 文件名安全片段(非法字符替换成下划线, 空白压成一个空格) */
function toFileNameSegment(input: string): string {
  return input
    .replace(ILLEGAL_FILENAME_CHARS, '_')
    .replace(/\s+/g, ' ')
    .trim()
    // 去掉替换非法字符后残留的首尾下划线, 文件名好看一点
    .replace(/^[_\s]+/, '')
    .replace(/[_\s]+$/, '');
}

function todayStamp(): string {
  const now = new Date();
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

export function AdminHackathonPeoplePage() {
  const { id } = useParams<{ id: string }>();
  const [searchParams, setSearchParams] = useSearchParams();
  const { showToast } = useToast();
  const [exporting, setExporting] = useState(false);

  // 页签由 URL query 决定: ?tab=registrations(默认) / ?tab=invitations
  const requestedTab = searchParams.get('tab');
  const tab: PeopleTab = requestedTab === 'invitations' || requestedTab === 'submissions' ? requestedTab : 'registrations';

  const {
    data: hackathon,
    isLoading,
    isError,
    error,
    refetch,
  } = useQuery({
    queryKey: ['hackathon', id],
    queryFn: () => hackathonsApi.getById(id as string),
    enabled: !!id,
  });

  const hackathonTitle = hackathon?.title ?? '';


  function handleTabChange(next: string) {
    setSearchParams(next === 'registrations' ? {} : { tab: next }, { replace: true });
  }

  async function handleExport() {
    if (!id) return;
    setExporting(true);
    try {
      const blob = await hackathonsApi.exportRegistrationsCsv(id);
      // 原生 Blob 下载: 不引入 xlsx / papaparse 之类的额外依赖
      const objectUrl = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = objectUrl;
      link.download = `黑客松报名名单-${toFileNameSegment(hackathonTitle) || "黑客松"}-${todayStamp()}.csv`;
      link.rel = 'noopener';
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
      showToast('报名名单已导出', 'success');
    } catch {
      showToast('导出失败，请重试', 'error');
    } finally {
      setExporting(false);
    }
  }

  return (
    <div>
      <AdminPageHeader
        eyebrow="Admin · Hackathons"
        title={hackathonTitle ? `活动管理 · ${hackathonTitle}` : '活动管理'}

        actions={
          <div className="flex flex-wrap items-center gap-3">
          <Link to="/admin/hackathons" className="inline-flex items-center gap-1.5 text-xs font-medium text-neutral-700 hover:underline"><ArrowLeft className="w-3.5 h-3.5" />返回活动列表</Link>
          <Link
            to={`/admin/hackathons/${id}`}
            className="inline-flex items-center gap-1.5 rounded-full border border-neutral-300 bg-neutral-0 px-3.5 py-1.5 text-xs font-medium text-neutral-800 hover:bg-neutral-50 transition-colors"
          >
            编辑活动配置
          </Link>
          </div>
        }
      />

      <div className="sticky top-16 z-10 mb-5 bg-neutral-0 pt-2">
        <Tabs
          value={tab}
          onChange={handleTabChange}
          ariaLabel="活动数据"
          idPrefix="admin-hackathon-people"
          items={PEOPLE_TABS.map((item) => ({ ...item }))}
          className="flex gap-1 overflow-x-auto border-b border-neutral-200/80"
          itemClassName={(_, active) =>
            `shrink-0 px-3.5 py-2.5 text-xs font-semibold flex items-center gap-1.5 border-b-2 transition-colors ${
              active ? 'border-brand-700 text-brand-900' : 'border-transparent text-neutral-500 hover:text-neutral-900'
            }`
          }
        />
      </div>

      {isError ? (
        <QueryErrorState error={error} onRetry={refetch} title="加载黑客松信息失败" />
      ) : isLoading ? (
        <div className="py-12 text-center text-sm text-neutral-500">加载中...</div>
      ) : (
        <>
          <TabPanel value={tab} tabKey="registrations" idPrefix="admin-hackathon-people">
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <p className="text-xs text-neutral-500">
                  导出全部报名记录，包含已取消报名及邀请人信息。
                </p>
                <Button
                  variant="secondary"
                  size="sm"
                  isLoading={exporting}
                  onClick={handleExport}
                  leftIcon={<Download className="w-4 h-4" />}
                >
                  导出 CSV
                </Button>
              </div>
              {id && <RegistrationsPanel key={id} hackathonId={id} />}
            </div>
          </TabPanel>

          <TabPanel value={tab} tabKey="invitations" idPrefix="admin-hackathon-people">
            {id ? <InvitationRecords key={id} hackathonId={id} /> : null}
          </TabPanel>
          <TabPanel value={tab} tabKey="submissions" idPrefix="admin-hackathon-people">
            {id ? <SubmissionsPanel hackathonId={id} /> : null}
          </TabPanel>
        </>
      )}
    </div>
  );
}
