import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Plus, Trash2, Edit2, Award, ChevronRight, ChevronDown, X, Layers } from 'lucide-react';
import { useApiMutation } from '../../hooks/useApiMutation';
import { useToast } from '../../components/auth/Toast';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { QueryErrorState } from '../../components/QueryErrorState';
import { badgesApi } from '../../lib/badgesApi';
import api from '../../lib/api';
import {
  AdminButton,
  AdminField,
  AdminLabel,
  AdminPageHeader,
  AdminSelect,
  ADMIN_CARD_CLASS,
} from './components/AdminForm';
import type {
  Badge,
  BadgeCriteriaType,
  BadgeCriteriaRule,
  BadgeCriteriaOp,
} from '@secondplanet/shared-types';

const criteriaTypeOptions: { value: BadgeCriteriaType; label: string }[] = [
  { value: 'course_completed', label: '完成课程' },
  { value: 'lessons_completed', label: '累计课时' },
  { value: 'streak_days', label: '连续学习天数' },
  { value: 'first_enrollment', label: '首次报名' },
  { value: 'practice_completed', label: '完成实践项目' },
  { value: 'points_reached', label: '积分达到' },
  // P1 修复(2026-07-24): 完成指定课程 (advanced DSL 才用得到, 在叶子节点配 courseId)
  { value: 'course_specific', label: '完成指定课程 (需配 courseId)' },
];

interface BadgeForm {
  code: string;
  name: string;
  description: string;
  icon: string;
  category: string;
  criteriaType: BadgeCriteriaType;
  criteriaValue: number;
  points: number;
  isActive: boolean;
  orderIndex: number;
  useAdvanced: boolean;
  criteriaJson: BadgeCriteriaRule | null;
  // P1 修复(2026-07-24): course_specific 用 — 提交时套到 criteriaJson.courseId
  specificCourseId: string;
}

const emptyForm: BadgeForm = {
  code: '',
  name: '',
  description: '',
  icon: 'award',
  category: 'general',
  criteriaType: 'lessons_completed' as BadgeCriteriaType,
  criteriaValue: 1,
  points: 0,
  isActive: true,
  orderIndex: 0,
  useAdvanced: false,
  criteriaJson: null,
  specificCourseId: '',
};

export function AdminBadgesPage() {
  const queryClient = useQueryClient();
  const { showToast } = useToast();
  const [isCreating, setIsCreating] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState(emptyForm);
  const [pendingDelete, setPendingDelete] = useState<Badge | null>(null);

  // P1-1: API 失败时不能再退化成「暂无徽章」空态 —— 必须让管理员分得清
  // 「一个徽章都没有」和「列表拉挂了」。
  const {
    data: badges,
    isLoading: badgesLoading,
    isError: badgesFailed,
    error: badgesError,
    refetch: refetchBadges,
  } = useQuery({
    queryKey: ['admin-badges'],
    queryFn: () => badgesApi.getAll(),
  });

  const { data: courses } = useQuery({
    queryKey: ['admin-courses-for-badges'],
    queryFn: async () => {
      const { data } = await api.get<Array<{ id: string; title: string; status: string }>>(
        '/api/v1/courses',
      );
      return data ?? [];
    },
  });

  const createMutation = useMutation({
    mutationFn: badgesApi.create,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin-badges'] });
      queryClient.invalidateQueries({ queryKey: ['badges', 'me'] });
      resetForm();
    },
  });

  const updateMutation = useMutation({
    mutationFn: ({ id, data }: { id: string; data: Partial<typeof emptyForm> }) => badgesApi.update(id, data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin-badges'] });
      queryClient.invalidateQueries({ queryKey: ['badges', 'me'] });
      resetForm();
    },
  });

  // P2-4b: 接 ConfirmDialog
  const deleteMutation = useApiMutation({
    mutationFn: badgesApi.delete,
    successMessage: '徽章已删除',
    invalidateKeys: [['admin-badges'], ['badges', 'me']],
  });

  const resetForm = () => {
    setIsCreating(false);
    setEditingId(null);
    setForm(emptyForm);
  };

  const startEdit = (badge: Badge) => {
    setEditingId(badge.id);
    setForm({
      code: badge.code,
      name: badge.name,
      description: badge.description,
      icon: badge.icon,
      category: badge.category,
      criteriaType: badge.criteriaType,
      criteriaValue: badge.criteriaValue,
      points: badge.points,
      isActive: badge.isActive,
      orderIndex: badge.orderIndex,
      useAdvanced: !!badge.criteriaJson,
      criteriaJson: badge.criteriaJson ?? null,
      specificCourseId: (badge.criteriaJson as any)?.courseId ?? '',
    });
    setIsCreating(true);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const base = {
      code: form.code,
      name: form.name,
      description: form.description,
      icon: form.icon,
      category: form.category,
      criteriaType: form.criteriaType,
      criteriaValue: Number(form.criteriaValue),
      points: Number(form.points),
      isActive: form.isActive,
      orderIndex: Number(form.orderIndex),
    };
    // P1-3: 嵌套规则优先 — useAdvanced 时清掉旧 flat 字段
    let payload: any = form.useAdvanced
      ? { ...base, criteriaValue: 1, criteriaJson: form.criteriaJson }
      : { ...base, criteriaJson: null };

    // P1 修复(2026-07-24): course_specific 时自动套 courseId 到 criteriaJson
    if (form.criteriaType === 'course_specific') {
      if (!form.specificCourseId.trim()) {
        showToast('course_specific 必须填 courseId', 'error');
        return;
      }
      payload = {
        ...base,
        criteriaValue: 1,
        criteriaJson: { type: 'course_specific', value: 1, courseId: form.specificCourseId.trim() },
      };
    }

    if (editingId) {
      updateMutation.mutate({ id: editingId, data: payload });
    } else {
      createMutation.mutate(payload);
    }
  };

  return (
    <div>
      <AdminPageHeader
        eyebrow="Admin · Badges"
        title="徽章管理"
        actions={
          <AdminButton
            onClick={() => {
              resetForm();
              setIsCreating(true);
            }}
          >
            <Plus className="w-4 h-4" /> 新增徽章
          </AdminButton>
        }
      />

      {isCreating && (
        <form
          onSubmit={handleSubmit}
          className={`${ADMIN_CARD_CLASS} p-5 md:p-6 mb-8`}
        >
          <div className="text-sm font-semibold text-neutral-900 mb-4">
            {editingId ? `编辑徽章 · ${form.code}` : '新增徽章'}
          </div>

          <div className="grid md:grid-cols-2 gap-4">
            <AdminField
              label="唯一标识 Code"
              value={form.code}
              onChange={(v) => setForm({ ...form, code: v })}
              required
              disabled={!!editingId}
            />
            <AdminField
              label="徽章名称"
              value={form.name}
              onChange={(v) => setForm({ ...form, name: v })}
              required
            />
            <AdminField
              label="图标名（如 award）"
              value={form.icon}
              onChange={(v) => setForm({ ...form, icon: v })}
            />
            <AdminField
              label="分组 Category"
              value={form.category}
              onChange={(v) => setForm({ ...form, category: v })}
            />
          </div>

          {/* P1-3 嵌套规则切换 */}
          <div className="mt-4 p-4 rounded-xl border border-neutral-200 bg-neutral-50/70 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <Layers className="w-4 h-4 text-brand-900 shrink-0" />
              <div>
                <div className="text-xs font-semibold text-neutral-900">
                  高级 · 嵌套条件 DSL
                </div>
                <div className="text-xs text-neutral-500 mt-0.5">
                  AND / OR / NOT 组合多条件 · 提交时自动覆盖单条件
                </div>
              </div>
            </div>
            <label className="inline-flex items-center gap-2 text-xs font-semibold text-neutral-700 cursor-pointer shrink-0">
              <input
                type="checkbox"
                checked={form.useAdvanced}
                onChange={(e) => {
                  const enabled = e.target.checked;
                  setForm((f) => ({
                    ...f,
                    useAdvanced: enabled,
                    // 首次开启给一个默认 AND 组合
                    criteriaJson:
                      enabled && !f.criteriaJson
                        ? { op: 'and', rules: [{ type: f.criteriaType, value: f.criteriaValue }] }
                        : f.criteriaJson,
                  }));
                }}
                className="w-4 h-4 rounded border-neutral-300 accent-brand-700"
              />
              {form.useAdvanced ? '已开启' : '关闭'}
            </label>
          </div>

          {!form.useAdvanced ? (
            <div className="grid md:grid-cols-2 gap-4 mt-4">
              <AdminSelect
                label="达成条件类型"
                value={form.criteriaType}
                onChange={(v) => setForm({ ...form, criteriaType: v as BadgeCriteriaType })}
                options={criteriaTypeOptions.map((o) => ({ value: o.value, label: o.label }))}
              />
              <AdminField
                label="达成阈值"
                type="number"
                value={String(form.criteriaValue)}
                onChange={(v) => setForm({ ...form, criteriaValue: Number(v) })}
                disabled={form.criteriaType === 'course_specific'}
              />
              {/* P1 修复(2026-07-24): course_specific 时显示 courseId 输入 */}
              {form.criteriaType === 'course_specific' && (
                <div className="md:col-span-2">
                  <AdminSelect
                    label="目标课程"
                    value={form.specificCourseId}
                    onChange={(v) => setForm({ ...form, specificCourseId: v })}
                    options={[
                      { value: '', label: '— 从课程库选择 —' },
                      ...(courses ?? []).map((course) => ({
                        value: course.id,
                        label: `${course.title}${course.status !== 'published' ? ' · 草稿' : ''}`,
                      })),
                    ]}
                  />
                </div>
              )}
            </div>
          ) : (
            <div className="mt-4">
              {/* P2-3: 「嵌套规则」是一组控件(AND/OR/NOT 组合)的分组标题,
                  不是某个单一控件的 label —— 用 role="group" + aria-labelledby
                  关联, 避免留一个指向不到任何控件的裸 <label>。 */}
              <AdminLabel id="admin-badge-rule-group-label">嵌套规则</AdminLabel>
              <div role="group" aria-labelledby="admin-badge-rule-group-label">
                <RuleBuilder
                  rule={form.criteriaJson ?? { op: 'and', rules: [] }}
                  onChange={(r) => setForm({ ...form, criteriaJson: r })}
                  depth={0}
                  courses={courses ?? []}
                />
              </div>
            </div>
          )}

          <div className="grid md:grid-cols-2 gap-4 mt-4">
            <AdminField
              label="解锁奖励积分"
              type="number"
              value={String(form.points)}
              onChange={(v) => setForm({ ...form, points: Number(v) })}
            />
            <AdminField
              label="排序"
              type="number"
              value={String(form.orderIndex)}
              onChange={(v) => setForm({ ...form, orderIndex: Number(v) })}
            />
          </div>
          <div className="mt-4">
            <AdminField
              label="描述 / 解锁条件"
              value={form.description}
              onChange={(v) => setForm({ ...form, description: v })}
              required
              multiline
            />
          </div>
          <label className="mt-4 inline-flex items-center gap-2 text-sm cursor-pointer">
            <input
              type="checkbox"
              checked={form.isActive}
              onChange={(e) => setForm({ ...form, isActive: e.target.checked })}
              className="w-4 h-4 rounded border-neutral-300 accent-brand-700"
            />
            <span className="font-medium text-neutral-700">启用徽章</span>
          </label>
          <div className="flex gap-2 mt-6 pt-4 border-t border-neutral-200/70">
            <AdminButton type="submit">
              {editingId ? '更新' : '保存'}
            </AdminButton>
            <AdminButton variant="secondary" onClick={resetForm}>
              取消
            </AdminButton>
          </div>
        </form>
      )}

      <div className={`${ADMIN_CARD_CLASS} overflow-hidden`}>
        <div className="hidden md:grid md:grid-cols-12 gap-4 px-5 py-3.5 bg-neutral-50 border-b border-neutral-200/80 text-xs font-semibold text-neutral-500">
          <div className="col-span-12 md:col-span-1">#</div>
          <div className="col-span-12 md:col-span-4">徽章</div>
          <div className="col-span-12 md:col-span-2">触发条件</div>
          <div className="col-span-12 md:col-span-1">积分</div>
          <div className="col-span-12 md:col-span-2">状态</div>
          <div className="col-span-12 md:col-span-2 text-right">操作</div>
        </div>
        {badges?.map((badge, i) => (
          <div
            key={badge.id}
            className={`grid grid-cols-1 md:grid-cols-12 gap-4 px-5 py-4 items-center text-sm ${
              i < (badges?.length ?? 0) - 1 ? 'border-b border-neutral-100' : ''
            } hover:bg-neutral-50/80 transition-colors`}
          >
            <div className="col-span-12 md:col-span-1 text-xs font-medium text-neutral-500 tabular-nums">
              {String(i + 1).padStart(2, '0')}
            </div>
            <div className="col-span-12 md:col-span-4 flex items-center gap-3 min-w-0">
              <div className="shrink-0 w-9 h-9 rounded-xl bg-brand-50 text-brand-900 flex items-center justify-center">
                <Award className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <div className="font-semibold text-neutral-900 truncate">{badge.name}</div>
                <div className="text-xs font-mono text-neutral-500 truncate">
                  {badge.code}
                </div>
              </div>
            </div>
            <div className="col-span-12 md:col-span-2 text-xs text-neutral-600">
              {criteriaTypeOptions.find((o) => o.value === badge.criteriaType)?.label} ≥ {badge.criteriaValue}
            </div>
            <div className="col-span-12 md:col-span-1 font-semibold text-neutral-900 text-sm tabular-nums">{badge.points}</div>
            <div className="col-span-12 md:col-span-2">
              <span
                className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                  badge.isActive
                    ? 'bg-success-100 text-success-700'
                    : 'bg-neutral-100 text-neutral-600'
                }`}
              >
                {badge.isActive ? '已启用' : '已停用'}
              </span>
            </div>
            <div className="col-span-12 md:col-span-2 flex items-center justify-end gap-1">
              <button
                type="button"
                onClick={() => startEdit(badge)}
                className="p-2 rounded-lg text-neutral-600 hover:bg-neutral-100 hover:text-neutral-900 transition-colors"
                title="编辑"
                aria-label={`编辑 ${badge.name}`}
              >
                <Edit2 className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setPendingDelete(badge)}
                className="p-2 rounded-lg text-danger-700 hover:bg-danger-100 transition-colors"
                title="删除"
                aria-label={`删除 ${badge.name}`}
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        ))}
        {badgesFailed ? (
          <QueryErrorState
            error={badgesError}
            onRetry={() => void refetchBadges()}
            title="加载徽章列表失败"
            className="border-0 py-10"
          />
        ) : badgesLoading ? (
          <div className="p-12 text-center text-sm text-neutral-500">加载中...</div>
        ) : (
          (!badges || badges.length === 0) && (
            <div className="p-16 text-center text-sm text-neutral-500">暂无徽章</div>
          )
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
        title="确认删除该徽章?"
        description={
          pendingDelete
            ? `「${pendingDelete.name}」(code: ${pendingDelete.code})删除后不可恢复,已发放的徽章记录将无法继续匹配该规则。`
            : ''
        }
        variant="danger"
        confirmText="确认删除"
      />
    </div>
  );
}

// ──────────────────────────────────────────────────────────────────────
// RuleBuilder — P1-3 嵌套条件 DSL 编辑器
//
// 节点类型:
//   - 组合: { op: 'and' | 'or' | 'not', rules: BadgeCriteriaRule[] }
//   - 叶子: { type: BadgeCriteriaType, value?: number }
//
// 操作:
//   - 切换 op (select)
//   - 叶子编辑 type / value
//   - 组合加/删子规则
//   - 叶子转组合 / 组合转叶子(在根节点:整组重置)
// ──────────────────────────────────────────────────────────────────────

const OP_OPTIONS: { value: BadgeCriteriaOp; label: string }[] = [
  { value: 'and', label: 'AND（全部满足）' },
  { value: 'or', label: 'OR（任一满足）' },
  { value: 'not', label: 'NOT（全部不满足）' },
];

const RULE_CONTROL_CLASS =
  'rounded-lg border border-neutral-200 bg-neutral-0 px-2.5 py-1.5 text-xs text-neutral-900 focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500/20 transition-colors';

function isOpRule(r: BadgeCriteriaRule): r is BadgeCriteriaRule & { op: BadgeCriteriaOp; rules: BadgeCriteriaRule[] } {
  return !!r.op;
}

function emptyLeaf(): BadgeCriteriaRule {
  return { type: 'lessons_completed', value: 1 };
}

function RuleBuilder({
  rule,
  onChange,
  depth,
  courses,
}: {
  rule: BadgeCriteriaRule;
  onChange: (r: BadgeCriteriaRule) => void;
  depth: number;
  courses: Array<{ id: string; title: string; status: string }>;
}) {
  const [expanded, setExpanded] = useState(true);

  if (isOpRule(rule)) {
    // 组合节点
    return (
      <div
        className="rounded-xl border border-neutral-200/80 bg-neutral-0 overflow-hidden"
        style={{ marginLeft: depth * 12 }}
      >
        <div className="flex items-center flex-wrap gap-2 px-3 py-2.5 bg-neutral-50 border-b border-neutral-200/80">
          <button
            type="button"
            onClick={() => setExpanded((e) => !e)}
            className="p-1 rounded-lg text-neutral-500 hover:bg-neutral-100 hover:text-neutral-900 transition-colors"
            aria-label={expanded ? '收起条件组' : '展开条件组'}
          >
            {expanded ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
          </button>
          <select
            aria-label="逻辑运算符"
            value={rule.op}
            onChange={(e) =>
              onChange({ ...rule, op: e.target.value as BadgeCriteriaOp })
            }
            className={`${RULE_CONTROL_CLASS} font-semibold`}
          >
            {OP_OPTIONS.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
          <span className="text-xs text-neutral-500 font-mono tabular-nums">
            {rule.rules.length} 子规则
          </span>
          <div className="ml-auto flex items-center gap-1.5">
            <button
              type="button"
              onClick={() =>
                onChange({
                  ...rule,
                  rules: [...rule.rules, emptyLeaf()],
                })
              }
              className="rounded-lg border border-neutral-200 bg-neutral-0 px-2.5 py-1 text-xs font-medium text-neutral-700 hover:bg-neutral-100 hover:text-neutral-900 transition-colors"
              title="加叶子"
            >
              + 叶子
            </button>
            <button
              type="button"
              onClick={() =>
                onChange({
                  ...rule,
                  rules: [...rule.rules, { op: 'and', rules: [] }],
                })
              }
              className="rounded-lg border border-neutral-200 bg-neutral-0 px-2.5 py-1 text-xs font-medium text-neutral-700 hover:bg-neutral-100 hover:text-neutral-900 transition-colors"
              title="加组合"
            >
              + 组合
            </button>
          </div>
        </div>
        {expanded && (
          <div className="p-3 space-y-2">
            {rule.rules.length === 0 && (
              <div className="text-xs text-neutral-500 italic p-2">
                空组合(永远不达成) · 点上面 + 叶子 / + 组合 添加
              </div>
            )}
            {rule.rules.map((child, idx) => (
              <div key={idx} className="flex items-start gap-1.5">
                <div className="flex-1 min-w-0">
                  <RuleBuilder
                    rule={child}
                    depth={depth + 1}
                    courses={courses}
                    onChange={(r) => {
                      const next = [...rule.rules];
                      next[idx] = r;
                      onChange({ ...rule, rules: next });
                    }}
                  />
                </div>
                <button
                  type="button"
                  onClick={() => {
                    const next = rule.rules.filter((_, i) => i !== idx);
                    onChange({ ...rule, rules: next });
                  }}
                  className="p-1.5 mt-1 rounded-lg text-neutral-500 hover:text-danger-700 hover:bg-danger-100 transition-colors"
                  title="删除"
                  aria-label="删除子规则"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    );
  }

  // 叶子节点
  return (
    <div
      className="rounded-xl border border-neutral-200/80 bg-neutral-50/50 p-2.5 flex items-center flex-wrap gap-2"
      style={{ marginLeft: depth * 12 }}
    >
      <span className="rounded-full bg-neutral-100 text-neutral-600 px-2 py-0.5 text-[11px] font-semibold">
        叶子
      </span>
      <select
        aria-label="叶子条件类型"
        value={rule.type ?? 'lessons_completed'}
        onChange={(e) =>
          onChange({ ...rule, type: e.target.value as BadgeCriteriaType })
        }
        className={`flex-1 min-w-[140px] ${RULE_CONTROL_CLASS}`}
      >
        {criteriaTypeOptions.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
      {rule.type === 'course_specific' ? (
        <select
          aria-label="目标课程"
          value={rule.courseId ?? ''}
          onChange={(e) => onChange({ ...rule, courseId: e.target.value, value: 1 })}
          className={`min-w-0 flex-1 ${RULE_CONTROL_CLASS}`}
        >
          <option value="">— 选择课程 —</option>
          {courses.map((course) => (
            <option key={course.id} value={course.id}>
              {course.title}{course.status !== 'published' ? ' · 草稿' : ''}
            </option>
          ))}
        </select>
      ) : (
        <>
          <span className="text-xs font-medium text-neutral-500">
            阈值
          </span>
          <input
            aria-label="阈值"
            type="number"
            value={rule.value ?? 1}
            onChange={(e) => onChange({ ...rule, value: Number(e.target.value) })}
            className={`w-20 ${RULE_CONTROL_CLASS}`}
          />
        </>
      )}
    </div>
  );
}
