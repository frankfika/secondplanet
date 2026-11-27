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
  ReviewStatus,
} from '@secondplanet/shared-types';

const PREFIX = '/api/v1/hackathons';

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
