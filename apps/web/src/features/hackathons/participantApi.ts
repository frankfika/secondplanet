import type {
  HackathonRegistration,
  Submission,
  UploadedFileMeta,
} from '@secondplanet/shared-types';
import { hackathonsApi } from '../../lib/hackathonsApi';

export type RegistrationAnswer = string | number | string[] | UploadedFileMeta | null;
export type RegistrationAnswers = Record<string, RegistrationAnswer>;

export type ParticipantRegistration = Omit<HackathonRegistration, 'answers'> & {
  answers?: RegistrationAnswers | null;
  /** 带推荐码但没能归因时，后端给出的明确提示（原先是静默丢归因） */
  inviteNotice?: string | null;
};

export interface ParticipantSubmission extends Omit<Submission, 'attachments'> {
  attachments?: UploadedFileMeta[] | null;
}

export interface SubmissionPayload {
  title: string;
  description: string;
  demoUrl?: string | null;
  repoUrl?: string | null;
  videoUrl?: string | null;
  materialsUrl?: string | null;
  materialsAccessCode?: string | null;
  status?: 'draft' | 'submitted';
}

// Local adapters keep this feature compatible while the shared API contract rolls out.
export const participantApi = {
  register: (id: string, answers: RegistrationAnswers, inviteToken?: string) =>
    (hackathonsApi.register as unknown as (
      hackathonId: string,
      payload: { answers: RegistrationAnswers; inviteToken?: string },
    ) => Promise<ParticipantRegistration>)(id, {
      answers,
      ...(inviteToken ? { inviteToken } : {}),
    }),

  getMyRegistration: async (id: string) =>
    (await hackathonsApi.getMyRegistration(id)) as ParticipantRegistration | null,

  getMySubmissions: async (id: string) =>
    (await hackathonsApi.getMySubmissions(id)) as ParticipantSubmission[],

  createSubmission: (id: string, payload: SubmissionPayload) =>
    (hackathonsApi.createSubmission as unknown as (
      hackathonId: string,
      body: SubmissionPayload,
    ) => Promise<ParticipantSubmission>)(id, payload),

  updateSubmission: (id: string, submissionId: string, payload: Partial<SubmissionPayload>) =>
    (hackathonsApi.updateSubmission as unknown as (
      hackathonId: string,
      id: string,
      body: Partial<SubmissionPayload>,
    ) => Promise<ParticipantSubmission>)(id, submissionId, payload),

  getRegistrationAttachmentUrl: (hackathonId: string, registrationId: string, fieldId: string) =>
    ((hackathonsApi as unknown as Record<string, unknown>).getRegistrationAttachmentUrl as (
      hackathonId: string,
      registrationId: string,
      fieldId: string,
    ) => Promise<{ downloadUrl: string }>)(hackathonId, registrationId, fieldId),

  getSubmissionAttachmentUrl: (hackathonId: string, submissionId: string, index: number) =>
    ((hackathonsApi as unknown as Record<string, unknown>).getSubmissionAttachmentUrl as (
      hackathonId: string,
      submissionId: string,
      index: number,
    ) => Promise<{ downloadUrl: string }>)(hackathonId, submissionId, index),
};

export function isActiveRegistration(registration?: ParticipantRegistration | null) {
  return !!registration && registration.status !== 'cancelled';
}
