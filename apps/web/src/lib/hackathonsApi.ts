import api from '../lib/api';
import type {
  Hackathon,
  HackathonListItem,
  HackathonWithDetails,
  HackathonRegistration,
  Team,
  Submission,
  Announcement,
  CreateHackathonRequest,
  UpdateHackathonRequest,
  CreateTeamRequest,
  CreateSubmissionRequest,
  UpdateSubmissionRequest,
  CreateAnnouncementRequest,
  RegisterHackathonRequest,
  ReviewHackathonRegistrationRequest,
  HackathonRegistrationList,
  HackathonRegistrationSummary,
  HackathonInvitationSummary,
  ReviewStatus,
  SubmissionStatus,
} from '@secondplanet/shared-types';

const PREFIX = '/api/v1/hackathons';

/** 黑客松评委(judges 表) —— 评审权限按 userId 关联登录账号 */
export interface HackathonJudge {
  id: string;
  hackathonId: string;
  userId?: string | null;
  name: string;
  title?: string | null;
  avatarUrl?: string | null;
  bio?: string | null;
  orderIndex: number;
  role: string;
}

export interface CreateJudgeRequest {
  name: string;
  /** 评委登录账号 userId —— 填了才能以该账号身份评审作品 */
  userId?: string;
  title?: string;
  avatarUrl?: string;
  bio?: string;
  orderIndex?: number;
  role?: 'judge' | 'advisor' | 'host';
}

export interface JudgeSubmissionRequest {
  score: number;
  feedback?: string;
  status?: SubmissionStatus;
}

export interface HackathonInvitationItem {
  id: string;
  hackathonId: string;
  inviterId: string;
  inviteeEmail?: string | null;
  inviteeName?: string | null;
  inviteeUserId?: string | null;
  token: string;
  message?: string | null;
  status: 'pending' | 'accepted' | 'revoked';
  rewardPointsAwarded?: number;
  rewardedAt?: string | null;
  acceptedAt?: string | null;
  createdAt: string;
  inviter?: {
    id: string;
    name: string;
    email?: string;
    avatarUrl?: string | null;
  };
  inviteeUser?: {
    id: string;
    name: string;
    email?: string;
    avatarUrl?: string | null;
  } | null;
}

export interface HackathonInvitationPreview {
  id: string;
  token: string;
  status: 'pending' | 'accepted' | 'revoked';
  message?: string | null;
  inviteeName?: string | null;
  createdAt: string;
  hackathon: {
    id: string;
    title: string;
    status: string;
    startDate: string;
    endDate: string;
    location?: string | null;
    allowInvitations?: boolean;
    inviteRewardEnabled?: boolean;
    inviteRewardPoints?: number;
    inviteRewardText?: string | null;
  };
  inviter: {
    id: string;
    name: string;
    avatarUrl?: string | null;
  };
}

export interface ReceivedHackathonInvitation extends HackathonInvitationPreview {
  hackathon: HackathonInvitationPreview['hackathon'] & {
    bannerUrl?: string | null;
  };
}

export const hackathonsApi = {
  getAll: async (params?: { status?: string; search?: string }): Promise<HackathonListItem[]> => {
    const { data } = await api.get(PREFIX, { params });
    return data;
  },

  getById: async (id: string): Promise<HackathonWithDetails> => {
    const { data } = await api.get(`${PREFIX}/${id}`);
    return data;
  },

  create: async (payload: CreateHackathonRequest): Promise<Hackathon> => {
    const { data } = await api.post(PREFIX, payload);
    return data;
  },

  update: async (id: string, payload: UpdateHackathonRequest): Promise<Hackathon> => {
    const { data } = await api.patch(`${PREFIX}/${id}`, payload);
    return data;
  },

  delete: async (id: string): Promise<{ message: string }> => {
    const { data } = await api.delete(`${PREFIX}/${id}`);
    return data;
  },

  register: async (
    id: string,
    payload: RegisterHackathonRequest = { answers: {} },
  ): Promise<HackathonRegistration> => {
    const { data } = await api.post(`${PREFIX}/${id}/register`, payload);
    return data;
  },

  cancelRegistration: async (id: string): Promise<HackathonRegistration> => {
    const { data } = await api.post(`${PREFIX}/${id}/cancel`);
    return data;
  },

  getMyRegistration: async (id: string): Promise<HackathonRegistration | null> => {
    const { data } = await api.get(`${PREFIX}/${id}/my-registration`);
    return data;
  },

  getRegistrations: async (
    id: string,
    params?: { status?: ReviewStatus; search?: string; page?: number; limit?: number },
  ): Promise<HackathonRegistrationList> => {
    const { data } = await api.get(`${PREFIX}/${id}/registrations`, { params });
    return data;
  },

  /**
   * 报名统计概览 —— 后台「报名审核」面板展示真实总数用。
   * 分页接口的 items.length 只是当前页条数(默认 limit=20), 直接拿它当总数
   * 会在报名超过 20 人时与前台「N 人已报名」对不上。
   */
  getRegistrationSummary: async (id: string): Promise<HackathonRegistrationSummary> => {
    const { data } = await api.get(`${PREFIX}/${id}/registrations/summary`);
    return data;
  },

  /** 邀请统计概览 —— 已接受/待接受/邀请人数/已发积分 */
  getInvitationSummary: async (
    id: string,
    scope: 'mine' | 'all' = 'all',
  ): Promise<HackathonInvitationSummary> => {
    const { data } = await api.get(`${PREFIX}/${id}/invitations/summary`, { params: { scope } });
    return data;
  },

  reviewRegistration: async (
    id: string,
    registrationId: string,
    payload: ReviewHackathonRegistrationRequest,
  ): Promise<HackathonRegistration> => {
    const { data } = await api.patch(`${PREFIX}/${id}/registrations/${registrationId}/review`, payload);
    return data;
  },

  getRegistrationAttachmentUrl: async (
    id: string,
    registrationId: string,
    fieldId: string,
  ): Promise<{ downloadUrl: string }> => {
    const { data } = await api.get(
      `${PREFIX}/${id}/registrations/${registrationId}/attachments/${encodeURIComponent(fieldId)}`,
    );
    return data;
  },

  getAnnouncements: async (id: string): Promise<Announcement[]> => {
    const { data } = await api.get(`${PREFIX}/${id}/announcements`);
    return data;
  },

  createAnnouncement: async (id: string, payload: CreateAnnouncementRequest): Promise<Announcement> => {
    const { data } = await api.post(`${PREFIX}/${id}/announcements`, payload);
    return data;
  },

  getTeams: async (id: string): Promise<Team[]> => {
    const { data } = await api.get(`${PREFIX}/${id}/teams`);
    return data;
  },

  createTeam: async (id: string, payload: CreateTeamRequest): Promise<Team> => {
    const { data } = await api.post(`${PREFIX}/${id}/teams`, payload);
    return data;
  },

  joinTeam: async (id: string, teamId: string): Promise<{ message: string }> => {
    const { data } = await api.post(`${PREFIX}/${id}/teams/${teamId}/join`);
    return data;
  },

  leaveTeam: async (id: string, teamId: string): Promise<{ message: string }> => {
    const { data } = await api.post(`${PREFIX}/${id}/teams/${teamId}/leave`);
    return data;
  },

  getMySubmissions: async (id: string): Promise<Submission[]> => {
    const { data } = await api.get(`${PREFIX}/${id}/submissions`);
    return data;
  },

  getAllSubmissions: async (id: string): Promise<Submission[]> => {
    const { data } = await api.get(`${PREFIX}/${id}/submissions/all`);
    return data;
  },

  createSubmission: async (id: string, payload: CreateSubmissionRequest): Promise<Submission> => {
    const { data } = await api.post(`${PREFIX}/${id}/submissions`, payload);
    return data;
  },

  updateSubmission: async (
    id: string,
    submissionId: string,
    payload: UpdateSubmissionRequest,
  ): Promise<Submission> => {
    const { data } = await api.patch(`${PREFIX}/${id}/submissions/${submissionId}`, payload);
    return data;
  },

  getSubmissionAttachmentUrl: async (
    id: string,
    submissionId: string,
    index: number,
  ): Promise<{ downloadUrl: string }> => {
    const { data } = await api.get(`${PREFIX}/${id}/submissions/${submissionId}/attachments/${index}`);
    return data;
  },

  // ===== 评审链路(P1-3 / P1-4): 评委名单 + 作品评审 =====

  listJudges: async (id: string): Promise<HackathonJudge[]> => {
    const { data } = await api.get(`${PREFIX}/${id}/judges`);
    return data;
  },

  createJudge: async (id: string, payload: CreateJudgeRequest): Promise<HackathonJudge> => {
    const { data } = await api.post(`${PREFIX}/${id}/judges`, payload);
    return data;
  },

  updateJudge: async (
    id: string,
    judgeId: string,
    payload: Partial<CreateJudgeRequest>,
  ): Promise<HackathonJudge> => {
    const { data } = await api.patch(`${PREFIX}/${id}/judges/${judgeId}`, payload);
    return data;
  },

  removeJudge: async (id: string, judgeId: string): Promise<{ message: string }> => {
    const { data } = await api.delete(`${PREFIX}/${id}/judges/${judgeId}`);
    return data;
  },

  judgeSubmission: async (
    id: string,
    submissionId: string,
    payload: JudgeSubmissionRequest,
  ): Promise<Submission> => {
    const { data } = await api.post(
      `${PREFIX}/${id}/submissions/${submissionId}/judge`,
      payload,
    );
    return data;
  },

  createInvitation: async (
    id: string,
    payload: { inviteeEmail?: string; inviteeName?: string; message?: string } = {},
  ): Promise<HackathonInvitationItem> => {
    const { data } = await api.post(`${PREFIX}/${id}/invitations`, payload);
    return data;
  },

  listInvitations: async (
    id: string,
    scope: 'mine' | 'all' = 'mine',
  ): Promise<HackathonInvitationItem[]> => {
    const { data } = await api.get(`${PREFIX}/${id}/invitations`, { params: { scope } });
    return data;
  },

  revokeInvitation: async (id: string, invitationId: string): Promise<HackathonInvitationItem> => {
    const { data } = await api.delete(`${PREFIX}/${id}/invitations/${invitationId}`);
    return data;
  },

  getInvitationByToken: async (token: string): Promise<HackathonInvitationPreview> => {
    const { data } = await api.get(`${PREFIX}/invitations/token/${encodeURIComponent(token)}`);
    return data;
  },

  getMyReceivedInvitations: async (): Promise<ReceivedHackathonInvitation[]> => {
    const { data } = await api.get(`${PREFIX}/invitations/mine`);
    return data;
  },
};
