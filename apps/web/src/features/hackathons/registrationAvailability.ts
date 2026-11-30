import type { HackathonStatus } from '@secondplanet/shared-types';

interface RegistrationWindow {
  status: HackathonStatus;
  registerStartAt?: string | Date | null;
  registerDeadline?: string | Date | null;
  endDate: string | Date;
}

// Match the API: an omitted deadline falls back to event end; equality is closed.
export function isHackathonRegistrationOpen(hackathon: RegistrationWindow): boolean {
  if (hackathon.status !== 'active' && hackathon.status !== 'upcoming') return false;
  if (hackathon.registerStartAt && !(new Date(hackathon.registerStartAt).getTime() <= Date.now())) return false;
  const deadline = new Date(hackathon.registerDeadline || hackathon.endDate).getTime();
  return Number.isFinite(deadline) && deadline > Date.now();
}

export function formatRegistrationDeadline(hackathon: RegistrationWindow): string {
  const date = new Date(hackathon.registerDeadline || hackathon.endDate);
  if (!Number.isFinite(date.getTime())) return '报名截止时间待确认';
  const label = date.toLocaleString('zh-CN', {
    timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hour12: false,
  });
  const opening = hackathon.registerStartAt ? new Date(hackathon.registerStartAt).toLocaleString('zh-CN', { timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false }) : '';
  return `${opening ? `报名开始：${opening} · ` : ''}报名截止：${label}（北京时间）${hackathon.registerDeadline ? '' : ' · 随活动结束'}`;
}

export function registrationClosedLabel(hackathon: RegistrationWindow): string {
  return hackathon.registerStartAt && new Date(hackathon.registerStartAt).getTime() > Date.now()
    ? '报名尚未开始' : '报名已截止';
}
