import type {
  Hackathon,
  UploadedFileMeta,
  HackathonRegistrationSummary,
  HackathonInvitationSummary,
} from '@secondplanet/shared-types';
import { hackathonsApi } from '../../../lib/hackathonsApi';

export type RegistrationMode = 'internal' | 'external';
export type RegistrationFieldType =
  | 'text'
  | 'textarea'
  | 'select'
  | 'multiselect'
  | 'number'
  | 'url'
  | 'file';

export interface RegistrationField {
  id: string;
  label: string;
  type: RegistrationFieldType;
  required: boolean;
  placeholder?: string;
  options?: string[];
  maxLength?: number;
}

export type AdminHackathon = Hackathon & {
  registrationMode?: RegistrationMode;
  registrationFields?: RegistrationField[];
  _count?: { registrations?: number };
};

export type RegistrationAttachment = UploadedFileMeta;

export interface AdminRegistration {
  id: string;
  hackathonId: string;
  userId: string;
  user?: { name?: string | null; email?: string | null } | null;
  answers?: Record<string, unknown> | Array<{ fieldId: string; value: unknown }>;
  formSnapshot?: RegistrationField[] | { fields?: RegistrationField[] } | null;
  reviewStatus?: string | null;
  reviewNote?: string | null;
  /** 该报名人是谁邀请来的（直接报名时为 null） */
  invitedBy?: { id: string; name: string } | null;
  attachments?: RegistrationAttachment[];
  registeredAt: Date | string;
  /** 报名状态: registered(有效) / cancelled(用户已取消) / checked_in */
  status?: string | null;
  deletedAt?: string | null;
}

type Page<T> = T[] | {
  items?: T[];
  data?: T[];
  registrations?: T[];
  submissions?: T[];
  /** 记录总数 —— 分页接口返回, 与 items.length(当前页条数)不是一回事 */
  total?: number;
};

/** 报名状态筛选：active = 有效报名（已报名 + 已签到），与前台「N 人已报名」口径一致 */
export type RegistrationStatusFilter = 'registered' | 'checked_in' | 'cancelled' | 'active';

interface AdminApi {
  getRegistrations: (
    hackathonId: string,
    params: { search?: string; status?: RegistrationStatusFilter; page?: number; limit?: number },
  ) => Promise<Page<AdminRegistration>>;
  /** 报名统计概览 —— 真实总数/有效报名/已取消, 不受分页影响 */
  getRegistrationSummary: (hackathonId: string) => Promise<HackathonRegistrationSummary>;
  /** 报名名单 CSV 导出 —— 后端返回 text/csv(带 BOM), 前端直接存成文件; 可按当前筛选导出 */
  exportRegistrationsCsv: (
    hackathonId: string,
    params?: { search?: string; status?: RegistrationStatusFilter },
  ) => Promise<Blob>;
  /** 管理员报名操作：签到 / 代取消（都写审计） */
  updateRegistration: (
    hackathonId: string,
    registrationId: string,
    action: 'check_in' | 'cancel',
  ) => Promise<AdminRegistration>;
  /** 邀请统计概览 —— 已接受/待接受/邀请人数/已发积分 */
  getInvitationSummary: (
    hackathonId: string,
    scope?: 'mine' | 'all',
  ) => Promise<HackathonInvitationSummary>;
  getRegistrationAttachmentUrl: (
    hackathonId: string,
    registrationId: string,
    fieldId: string,
  ) => Promise<{ downloadUrl: string }>;
  getSubmissionAttachmentUrl: (
    hackathonId: string,
    submissionId: string,
    index: number,
  ) => Promise<{ downloadUrl: string }>;
}

// Temporary feature-local typing until the shared API/types land on this branch.
export const adminHackathonsApi = hackathonsApi as unknown as typeof hackathonsApi & AdminApi;

export function pageItems<T>(page: Page<T>): T[] {
  if (Array.isArray(page)) return page;
  return page.items ?? page.data ?? page.registrations ?? page.submissions ?? [];
}

/**
 * 记录总数 —— 与 pageItems 返回的「当前页条数」不是一个东西。
 * 分页接口会额外带 total, 直接拿 items.length 当总数会在超过一页时对不上。
 */
export function pageTotal<T>(page: Page<T> | undefined): number {
  if (!page) return 0;
  if (Array.isArray(page)) return page.length;
  return page.total ?? page.items?.length ?? 0;
}
