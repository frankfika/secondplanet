import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Building2, Trash2, Mail, Phone } from 'lucide-react';
import { useApiMutation } from '../../hooks/useApiMutation';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { QueryErrorState } from '../../components/QueryErrorState';
import api from '../../lib/api';
import { useEnum } from '../../lib/cms';
import { AdminPageHeader, ADMIN_CARD_CLASS } from './components/AdminForm';

interface Inquiry {
  id: string;
  name: string;
  email: string;
  company: string;
  teamSize: string;
  phone?: string;
  topic: string;
  description?: string;
  status: 'pending' | 'contacted' | 'qualified' | 'closed' | 'archived';
  createdAt: string;
}

const STATUS_OPTIONS: Inquiry['status'][] = ['pending', 'contacted', 'qualified', 'closed', 'archived'];

export function AdminEnterprisePage() {
  const queryClient = useQueryClient();
  const [filter, setFilter] = useState<Inquiry['status'] | 'all'>('all');
  const [expanded, setExpanded] = useState<string | null>(null);
  const [pendingDelete, setPendingDelete] = useState<Inquiry | null>(null);
  const { getLabel: getInquiryLabel } = useEnum('inquiry_status');

  // P1-1: 拉取失败时不能静默显示「暂无企业咨询」—— 客服线索可能正躺在
  // 后端里, 只是这一次请求挂了。错误态优先于空态。
  const {
    data: inquiries,
    isLoading: inquiriesLoading,
    isError: inquiriesFailed,
    error: inquiriesError,
    refetch: refetchInquiries,
  } = useQuery({
    queryKey: ['admin-enterprise'],
    queryFn: async () => {
      const { data } = await api.get<Inquiry[]>('/api/v1/enterprise/inquiries');
      return data;
    },
  });

  const updateMutation = useMutation({
    mutationFn: ({ id, status }: { id: string; status: Inquiry['status'] }) =>
      api.patch(`/api/v1/enterprise/inquiries/${id}/status`, { status }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['admin-enterprise'] }),
  });

  // P2-4b: 接 ConfirmDialog
  const deleteMutation = useApiMutation({
    mutationFn: (id: string) => api.delete(`/api/v1/enterprise/inquiries/${id}`),
    successMessage: '已删除',
    invalidateKeys: [['admin-enterprise']],
  });

  const filtered = inquiries?.filter((i) => filter === 'all' || i.status === filter);

  return (
    <div>
      <AdminPageHeader
        eyebrow="Admin · Enterprise"
        title="企业咨询"
        actions={
          <div className="flex flex-wrap items-center gap-1.5">
            {(['all', ...STATUS_OPTIONS] as const).map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => setFilter(s)}
                className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                  filter === s
                    ? 'bg-neutral-900 text-neutral-0'
                    : 'border border-neutral-200 bg-neutral-0 text-neutral-600 hover:bg-neutral-50 hover:text-neutral-900'
                }`}
              >
                {s === 'all' ? '全部' : getInquiryLabel(s)}
              </button>
            ))}
          </div>
        }
      />

      <div className={`${ADMIN_CARD_CLASS} overflow-hidden`}>
        <div className="hidden md:grid md:grid-cols-12 gap-4 px-5 py-3.5 bg-neutral-50 border-b border-neutral-200/80 text-xs font-semibold text-neutral-500">
          <div className="col-span-12 md:col-span-1">#</div>
          <div className="col-span-12 md:col-span-3">企业</div>
          <div className="col-span-12 md:col-span-2">联系人</div>
          <div className="col-span-12 md:col-span-2">主题</div>
          <div className="col-span-12 md:col-span-1">团队规模</div>
          <div className="col-span-12 md:col-span-2">状态</div>
          <div className="col-span-12 md:col-span-1 text-right">操作</div>
        </div>
        {inquiriesFailed ? (
          <QueryErrorState
            error={inquiriesError}
            onRetry={() => void refetchInquiries()}
            title="加载企业咨询失败"
            className="border-0 py-10"
          />
        ) : inquiriesLoading ? (
          <div className="p-12 text-center text-sm text-neutral-500">加载中...</div>
        ) : (
          <>
            {filtered?.map((inq, i) => (
              <div
                key={inq.id}
                className={`border-b border-neutral-100 last:border-b-0 ${
                  expanded === inq.id ? 'bg-neutral-50/80' : 'hover:bg-neutral-50/70'
                } transition-colors`}
              >
                <div
                  className="grid grid-cols-1 md:grid-cols-12 gap-4 px-5 py-4 items-center text-sm cursor-pointer"
                  onClick={() => setExpanded(expanded === inq.id ? null : inq.id)}
                >
                  <div className="col-span-12 md:col-span-1 text-xs font-medium text-neutral-500 tabular-nums">
                    {String(i + 1).padStart(2, '0')}
                  </div>
                  <div className="col-span-12 md:col-span-3 font-semibold text-neutral-900 truncate flex items-center gap-2">
                    <Building2 className="w-4 h-4 text-brand-900 shrink-0" />
                    <span className="truncate">{inq.company}</span>
                  </div>
                  <div className="col-span-12 md:col-span-2 text-xs min-w-0">
                    <div className="font-semibold text-neutral-900 truncate">{inq.name}</div>
                    <div className="text-neutral-500 truncate">{inq.email}</div>
                  </div>
                  <div className="col-span-12 md:col-span-2 text-xs text-neutral-600 truncate">{inq.topic}</div>
                  <div className="col-span-12 md:col-span-1 text-xs font-medium text-neutral-700 tabular-nums">
                    {inq.teamSize}
                  </div>
                  <div className="col-span-12 md:col-span-2" onClick={(e) => e.stopPropagation()}>
                    <select
                      aria-label="更新状态"
                      value={inq.status}
                      onChange={(e) =>
                        updateMutation.mutate({ id: inq.id, status: e.target.value as Inquiry['status'] })
                      }
                      className="rounded-lg border border-neutral-200 bg-neutral-50/70 px-2.5 py-1.5 text-xs font-medium text-neutral-800 focus:border-brand-500 focus:bg-neutral-0 focus:outline-none focus:ring-2 focus:ring-brand-500/20 transition-colors"
                    >
                      {STATUS_OPTIONS.map((s) => (
                        <option key={s} value={s}>
                          {getInquiryLabel(s)}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="col-span-12 md:col-span-1 flex items-center justify-end gap-1" onClick={(e) => e.stopPropagation()}>
                    <button
                      type="button"
                      onClick={() => setPendingDelete(inq)}
                      className="p-2 rounded-lg text-danger-700 hover:bg-danger-100 transition-colors"
                      title="删除"
                      aria-label={`删除 ${inq.company}`}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                {/* Expanded details */}
                {expanded === inq.id && (
                  <div className="px-6 pb-6 border-t border-neutral-200/70 bg-neutral-50/50">
                    <div className="grid md:grid-cols-2 gap-6 mt-4 text-sm">
                      <div>
                        <div className="text-xs font-semibold text-neutral-500 mb-2.5">
                          联系人信息
                        </div>
                        <div className="space-y-1.5">
                          <div className="flex items-center gap-2">
                            <span className="text-neutral-500 w-16 text-xs font-medium">姓名</span>
                            <span className="font-semibold text-neutral-900">{inq.name}</span>
                          </div>
                          <div className="flex items-center gap-2">
                            <span className="text-neutral-500 w-16 text-xs font-medium">邮箱</span>
                            <a href={`mailto:${inq.email}`} className="font-medium text-brand-900 hover:underline flex items-center gap-1">
                              <Mail className="w-3.5 h-3.5" /> {inq.email}
                            </a>
                          </div>
                          {inq.phone && (
                            <div className="flex items-center gap-2">
                              <span className="text-neutral-500 w-16 text-xs font-medium">电话</span>
                              <a href={`tel:${inq.phone}`} className="font-medium text-brand-900 hover:underline flex items-center gap-1">
                                <Phone className="w-3.5 h-3.5" /> {inq.phone}
                              </a>
                            </div>
                          )}
                          <div className="flex items-center gap-2">
                            <span className="text-neutral-500 w-16 text-xs font-medium">公司</span>
                            <span className="font-semibold text-neutral-900">{inq.company}</span>
                          </div>
                          <div className="flex items-center gap-2">
                            <span className="text-neutral-500 w-16 text-xs font-medium">团队</span>
                            <span className="font-semibold text-neutral-900">{inq.teamSize} 人</span>
                          </div>
                        </div>
                      </div>
                      <div>
                        <div className="text-xs font-semibold text-neutral-500 mb-2">
                          咨询主题
                        </div>
                        <div className="font-semibold text-neutral-900 mb-3">{inq.topic}</div>
                        {inq.description && (
                          <>
                            <div className="text-xs font-semibold text-neutral-500 mb-2">
                              需求描述
                            </div>
                            <p className="text-neutral-600 leading-relaxed whitespace-pre-wrap">{inq.description}</p>
                          </>
                        )}
                      </div>
                    </div>
                    <div className="mt-4 pt-3.5 border-t border-neutral-200/70 text-xs text-neutral-500 tabular-nums">
                      提交时间 · {new Date(inq.createdAt).toLocaleString('zh-CN')}
                    </div>
                  </div>
                )}
              </div>
            ))}
            {(!filtered || filtered.length === 0) && (
              <div className="p-16 text-center text-sm text-neutral-500">暂无企业咨询</div>
            )}
          </>
        )}
      </div>

      <ConfirmDialog
        open={!!pendingDelete}
        onClose={() => setPendingDelete(null)}
        onConfirm={async () => {
          if (!pendingDelete) return;
          const id = pendingDelete.id;
          setPendingDelete(null);
          await deleteMutation.mutateAsync(id);
        }}
        title="确认删除该企业咨询?"
        description={
          pendingDelete
            ? `${pendingDelete.company} / ${pendingDelete.name} 的咨询记录将彻底删除,不可恢复。`
            : ''
        }
        variant="danger"
        confirmText="确认删除"
      />
    </div>
  );
}
