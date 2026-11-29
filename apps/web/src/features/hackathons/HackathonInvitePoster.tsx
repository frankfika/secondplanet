/**
 * 黑客松专属邀请海报。
 * 2026-11-29 反馈自动生成的观感不佳, 已从邀请入口下线(无引用); 恢复前需先支持自定义模板。
 */
import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { Check, Copy, Download, Loader2 } from 'lucide-react';
import { useToast } from '../../components/auth/Toast';

interface HackathonInvitePosterProps {
  hackathonTitle: string;
  tagline?: string | null;
  posterSrc: string;
  dateRange: string;
  location: string;
  inviterName: string;
  inviteUrl: string;
  inviteRewardEnabled?: boolean;
  inviteRewardPoints?: number;
  inviteRewardText?: string | null;
}

function wrapTextLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number,
): string[] {
  const chars = Array.from(text.trim());
  if (!chars.length) return [];
  const lines: string[] = [];
  let line = '';
  for (let i = 0; i < chars.length; i++) {
    const ch = chars[i];
    if (ch === '\n') {
      lines.push(line);
      line = '';
      if (lines.length >= maxLines) break;
      continue;
    }
    const test = line + ch;
    if (ctx.measureText(test).width > maxWidth && line.length > 0) {
      lines.push(line);
      line = ch;
      if (lines.length >= maxLines) break;
    } else {
      line = test;
    }
  }
  if (line && lines.length < maxLines) {
    lines.push(line);
  } else if (lines.length === maxLines && chars.join('').length > lines.join('').length) {
    lines[maxLines - 1] = `${lines[maxLines - 1].slice(0, -1)}…`;
  }
  return lines;
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Image load failed'));
    img.src = src;
  });
}

export function HackathonInvitePoster({
  hackathonTitle,
  tagline,
  posterSrc,
  dateRange,
  location,
  inviterName,
  inviteUrl,
  inviteRewardEnabled,
  inviteRewardPoints,
  inviteRewardText,
}: HackathonInvitePosterProps) {
  const { showToast } = useToast();
  const [dataUrl, setDataUrl] = useState<string>('');
  const [generating, setGenerating] = useState<boolean>(true);
  const [copied, setCopied] = useState<boolean>(false);

  useEffect(() => {
    let cancelled = false;
    setGenerating(true);

    async function renderPoster() {
      const width = 900;
      const height = 1260;
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      // 1. 深邃曜石背景
      ctx.fillStyle = 'rgb(11, 15, 20)';
      ctx.fillRect(0, 0, width, height);

      // 2. 顶部活动主海报（铺满并渐隐融合到底部）
      const bannerH = 510;
      try {
        const resolvedSrc = posterSrc.startsWith('/')
          ? `${window.location.origin}${posterSrc}`
          : posterSrc;
        const heroImg = await loadImage(resolvedSrc);
        const scale = Math.max(width / heroImg.width, bannerH / heroImg.height);
        const drawW = heroImg.width * scale;
        const drawH = heroImg.height * scale;
        const dx = (width - drawW) / 2;
        const dy = (bannerH - drawH) / 2;
        ctx.save();
        ctx.beginPath();
        ctx.rect(0, 0, width, bannerH);
        ctx.clip();
        ctx.drawImage(heroImg, dx, dy, drawW, drawH);
        ctx.restore();
      } catch {
        const grad = ctx.createLinearGradient(0, 0, width, bannerH);
        grad.addColorStop(0, 'rgb(6, 78, 59)');
        grad.addColorStop(1, 'rgb(15, 23, 42)');
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, width, bannerH);
      }

      const fade = ctx.createLinearGradient(0, bannerH - 220, 0, bannerH);
      fade.addColorStop(0, 'rgba(11, 15, 20, 0)');
      fade.addColorStop(1, 'rgb(11, 15, 20)');
      ctx.fillStyle = fade;
      ctx.fillRect(0, bannerH - 220, width, 220);

      // 顶部右上角 LIVE HACKATHON 徽标
      drawRoundedRect(ctx, 56, 44, 290, 46, 23);
      ctx.fillStyle = 'rgba(11, 15, 20, 0.78)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(16, 185, 129, 0.55)';
      ctx.lineWidth = 2;
      ctx.stroke();

      ctx.fillStyle = 'rgb(16, 185, 129)';
      ctx.beginPath();
      ctx.arc(84, 67, 6, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = 'rgb(248, 250, 252)';
      ctx.font = '600 20px "Noto Sans SC", system-ui, sans-serif';
      ctx.fillText('LIVE HACKATHON · 邀请函', 102, 74);

      // 3. 主体文字与邀请人信息
      let y = 555;
      ctx.fillStyle = 'rgb(110, 231, 183)';
      ctx.font = '600 26px "Noto Sans SC", system-ui, sans-serif';
      ctx.fillText(`「${inviterName}」邀请你一起参加`, 56, y);

      y += 66;
      ctx.fillStyle = 'rgb(255, 255, 255)';
      ctx.font = '800 50px "Noto Sans SC", system-ui, sans-serif';
      const titleLines = wrapTextLines(ctx, hackathonTitle, width - 112, 2);
      for (const line of titleLines) {
        ctx.fillText(line, 56, y);
        y += 64;
      }

      if (tagline?.trim()) {
        ctx.fillStyle = 'rgb(110, 231, 183)';
        ctx.font = '500 24px "Noto Sans SC", system-ui, sans-serif';
        const taglineLines = wrapTextLines(ctx, tagline.trim(), width - 112, 2);
        for (const line of taglineLines) {
          ctx.fillText(line, 56, y + 2);
          y += 34;
        }
        y += 8;
      } else {
        y += 8;
      }

      ctx.fillStyle = 'rgb(148, 163, 184)';
      ctx.font = '500 26px "Noto Sans SC", system-ui, sans-serif';
      ctx.fillText(`${dateRange}  ·  ${location || '线上'}`, 56, y + 4);
      y += 58;

      // 4. 邀请奖励亮点卡（仅开启奖励且有内容时显示）
      const rewardLine =
        inviteRewardText?.trim() ||
        (inviteRewardPoints && inviteRewardPoints > 0
          ? `通过你的邀请链接报名，即可为你积累 +${inviteRewardPoints} 积分激励`
          : '');
      if (inviteRewardEnabled && (rewardLine || (inviteRewardPoints && inviteRewardPoints > 0))) {
        const cardY = Math.max(y + 12, 790);
        const cardH = 148;
        drawRoundedRect(ctx, 56, cardY, width - 112, cardH, 22);
        ctx.fillStyle = 'rgba(16, 185, 129, 0.14)';
        ctx.fill();
        ctx.strokeStyle = 'rgba(16, 185, 129, 0.45)';
        ctx.lineWidth = 2;
        ctx.stroke();

        ctx.fillStyle = 'rgb(110, 231, 183)';
        ctx.font = '700 23px "Noto Sans SC", system-ui, sans-serif';
        const badgeText =
          inviteRewardPoints && inviteRewardPoints > 0
            ? `邀请有奖 · 每邀 1 人 +${inviteRewardPoints} 积分`
            : '邀请有奖活动';
        ctx.fillText(badgeText, 84, cardY + 46);

        ctx.fillStyle = 'rgb(226, 232, 240)';
        ctx.font = '400 22px "Noto Sans SC", system-ui, sans-serif';
        const descLines = wrapTextLines(ctx, rewardLine, width - 168, 2);
        let ry = cardY + 86;
        for (const line of descLines) {
          ctx.fillText(line, 84, ry);
          ry += 32;
        }
      }

      // 5. 票根虚线分割
      const stubY = 985;
      ctx.save();
      ctx.setLineDash([10, 10]);
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.18)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(56, stubY);
      ctx.lineTo(width - 56, stubY);
      ctx.stroke();
      ctx.restore();

      // 6. 底部扫码区与专属二维码
      ctx.fillStyle = 'rgb(255, 255, 255)';
      ctx.font = '700 30px "Noto Sans SC", system-ui, sans-serif';
      ctx.fillText('扫码立即报名参赛', 56, stubY + 95);

      ctx.fillStyle = 'rgb(148, 163, 184)';
      ctx.font = '400 22px "Noto Sans SC", system-ui, sans-serif';
      ctx.fillText('长按识别或浏览器扫码直达专属邀请通道', 56, stubY + 138);

      ctx.fillStyle = 'rgb(16, 185, 129)';
      ctx.font = '700 22px "Noto Sans SC", system-ui, sans-serif';
      ctx.fillText('SecondPlanet · AI 黑客松', 56, stubY + 195);

      const qrDataUrl = await QRCode.toDataURL(inviteUrl, {
        width: 240,
        margin: 1,
      });
      const qrImg = await loadImage(qrDataUrl);

      const qrBoxSize = 196;
      const qrX = width - 56 - qrBoxSize;
      const qrY = stubY + 38;
      drawRoundedRect(ctx, qrX, qrY, qrBoxSize, qrBoxSize, 20);
      ctx.fillStyle = 'rgb(255, 255, 255)';
      ctx.fill();
      ctx.drawImage(qrImg, qrX + 12, qrY + 12, qrBoxSize - 24, qrBoxSize - 24);

      if (!cancelled) {
        setDataUrl(canvas.toDataURL('image/png'));
        setGenerating(false);
      }
    }

    renderPoster().catch(() => {
      if (!cancelled) setGenerating(false);
    });

    return () => {
      cancelled = true;
    };
  }, [
    hackathonTitle,
    tagline,
    posterSrc,
    dateRange,
    location,
    inviterName,
    inviteUrl,
    inviteRewardEnabled,
    inviteRewardPoints,
    inviteRewardText,
  ]);

  function handleDownload() {
    if (!dataUrl) return;
    const link = document.createElement('a');
    link.href = dataUrl;
    link.download = `${hackathonTitle}-专属邀请海报.png`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    showToast('专属邀请海报已下载', 'success');
  }

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(inviteUrl);
      setCopied(true);
      showToast('邀请链接已复制', 'success');
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      showToast('请切换回“邀请链接”手动复制', 'error');
    }
  }

  return (
    <div className="space-y-4">
      <div className="rounded-2xl border border-neutral-200/80 bg-neutral-50 p-4 flex flex-col items-center">
        {generating || !dataUrl ? (
          <div className="w-full max-w-[310px] aspect-[900/1260] rounded-2xl bg-neutral-950 text-ink-fg flex flex-col items-center justify-center gap-2">
            <Loader2 className="w-6 h-6 animate-spin text-brand-300" />
            <span className="text-xs text-ink-fg/75">正在生成专属邀请海报…</span>
          </div>
        ) : (
          <img
            src={dataUrl}
            alt="专属邀请海报"
            className="w-full max-w-[310px] rounded-2xl border border-neutral-200 shadow-md"
          />
        )}
      </div>

      <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
        <button
          type="button"
          onClick={handleDownload}
          disabled={generating || !dataUrl}
          className="h-10 shrink-0 sm:flex-1 inline-flex items-center justify-center gap-2 rounded-full bg-brand-700 text-ink-fg px-5 text-xs sm:text-sm font-semibold hover:bg-brand-900 transition-colors disabled:opacity-50"
        >
          <Download className="w-4 h-4" />
          <span>下载邀请海报 (PNG)</span>
        </button>
        <button
          type="button"
          onClick={handleCopy}
          className="inline-flex h-10 items-center justify-center gap-1.5 rounded-full border border-neutral-300 bg-neutral-0 text-neutral-900 px-4 text-xs sm:text-sm font-medium hover:bg-neutral-50 transition-colors"
        >
          {copied ? <Check className="w-4 h-4 text-brand-900" /> : <Copy className="w-4 h-4" />}
          <span>{copied ? '已复制链接' : '复制链接'}</span>
        </button>
      </div>
    </div>
  );
}
