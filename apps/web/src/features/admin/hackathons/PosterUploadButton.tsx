import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import { uploadsApi } from '../../../lib/uploadsApi';

/** Crop in source pixels before resizing so every uploaded poster has the slot's ratio. */
export async function cropPoster(file: File, ratio: number, focusX = 0.5, focusY = 0.5): Promise<File> {
  if (!file.type.startsWith('image/')) throw new Error('请选择图片文件');
  const sourceUrl = URL.createObjectURL(file);
  try {
    const image = new Image();
    await new Promise<void>((resolve, reject) => {
      image.onload = () => resolve();
      image.onerror = () => reject(new Error('图片无法读取，请使用 JPG、PNG 或 WebP 图片'));
      image.src = sourceUrl;
    });
    const width = Math.min(image.naturalWidth, image.naturalHeight * ratio);
    const height = width / ratio;
    if (!width || !height) throw new Error('图片尺寸无效');
    const scale = Math.min(1, 1920 / Math.max(width, height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(width * scale);
    canvas.height = Math.round(height * scale);
    const context = canvas.getContext('2d');
    if (!context) throw new Error('浏览器暂不支持图片裁剪');
    context.drawImage(
      image,
      (image.naturalWidth - width) * focusX,
      (image.naturalHeight - height) * focusY,
      width,
      height,
      0,
      0,
      canvas.width,
      canvas.height,
    );
    const blob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob((result) => {
        if (result) resolve(result);
        else reject(new Error('图片裁剪失败，请重试'));
      }, 'image/png');
    });
    return new File([blob], `${file.name.replace(/\.[^.]+$/, '')}-cropped.png`, { type: 'image/png' });
  } finally {
    URL.revokeObjectURL(sourceUrl);
  }
}

interface Props {
  scope: 'hackathon-banner' | 'hackathon-portrait-banner';
  refId?: string;
  label: string;
  existingUrl: string;
  onUploaded: (url: string) => void;
  onClear: () => void;
}

export function PosterUploadButton({ scope, refId, label, existingUrl, onUploaded, onClear }: Props) {
  const input = useRef<HTMLInputElement>(null);
  const pendingUpload = useRef<AbortController | null>(null);
  useEffect(() => () => pendingUpload.current?.abort(), []);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState('');
  const [focusX, setFocusX] = useState(0.5);
  const [focusY, setFocusY] = useState(0.5);
  useEffect(() => {
    if (!selectedFile) {
      setPreviewUrl('');
      return;
    }
    const url = URL.createObjectURL(selectedFile);
    setPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [selectedFile]);
  const portrait = scope === 'hackathon-portrait-banner';

  function selectFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;
    setError('');
    setFocusX(0.5);
    setFocusY(0.5);
    setSelectedFile(file);
    event.target.value = '';
  }

  async function upload() {
    if (!selectedFile) return;
    const controller = new AbortController();
    pendingUpload.current = controller;
    setBusy(true);
    setError('');
    setStatus('正在裁剪…');
    try {
      const cropped = await cropPoster(selectedFile, portrait ? 3 / 4 : 16 / 10, focusX, focusY);
      if (controller.signal.aborted) return;
      const result = await uploadsApi.upload({
        signal: controller.signal,
        scope,
        refId,
        file: cropped,
        onProgress: ({ percent }) => setStatus(`上传中 ${percent}%`),
      });
      if (controller.signal.aborted) return;
      if (!result.publicUrl) throw new Error('上传未返回图片地址，请重试');
      onUploaded(result.publicUrl);
      setSelectedFile(null);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : '图片上传失败');
    } finally {
      setBusy(false);
      if (input.current) input.current.value = '';
    }
  }

  return (
    <div className="space-y-2">
      <div className="flex items-center gap-2">
        <input ref={input} type="file" accept="image/*" aria-label={label} onChange={selectFile} disabled={busy} className="hidden" />
        <button type="button" disabled={busy} onClick={() => input.current?.click()} className="rounded-full bg-neutral-900 px-3.5 py-1.5 text-xs font-semibold text-neutral-0 disabled:opacity-50">
          {busy ? status : label}
        </button>
        {existingUrl && <button type="button" disabled={busy} onClick={onClear} className="rounded-full border border-neutral-300 px-3 py-1.5 text-xs">清除</button>}
      </div>
      <p className="text-xs text-neutral-500">自动按 {portrait ? '3:4' : '16:10'} 居中裁剪，可在上传前调整保留区域。</p>
      {selectedFile && previewUrl && (
        <div className="space-y-3 rounded-lg border border-neutral-300 p-3">
          <div className="max-w-sm overflow-hidden rounded-lg bg-neutral-100" style={{ aspectRatio: portrait ? '3 / 4' : '16 / 10' }}>
            <img src={previewUrl} alt="裁剪预览" className="h-full w-full object-cover" style={{ objectPosition: `${focusX * 100}% ${focusY * 100}%` }} />
          </div>
          <label className="block text-xs">左右位置<input aria-label="裁剪左右位置" type="range" min="0" max="1" step="0.01" value={focusX} disabled={busy} onChange={(event) => setFocusX(Number(event.target.value))} className="mt-1 block w-full" /></label>
          <label className="block text-xs">上下位置<input aria-label="裁剪上下位置" type="range" min="0" max="1" step="0.01" value={focusY} disabled={busy} onChange={(event) => setFocusY(Number(event.target.value))} className="mt-1 block w-full" /></label>
          <div className="flex gap-2">
            <button type="button" disabled={busy} onClick={upload} className="rounded-full bg-neutral-900 px-3 py-1.5 text-xs text-neutral-0 disabled:opacity-50">{busy ? status : '确认裁剪并上传'}</button>
            <button type="button" disabled={busy} onClick={() => setSelectedFile(null)} className="rounded-full border border-neutral-300 px-3 py-1.5 text-xs">取消裁剪</button>
          </div>
        </div>
      )}
      {error && <p role="alert" className="text-xs text-danger-700">{error}</p>}
    </div>
  );
}
