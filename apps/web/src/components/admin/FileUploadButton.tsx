/**
 * FileUploadButton — 通用 file picker + presigned upload
 */
import { useRef, useState } from 'react';
import { Upload, X, Check } from 'lucide-react';
import { uploadsApi, UploadScope, UploadResult } from '../../lib/uploadsApi';

interface Props {
  scope: UploadScope;
  refId?: string;
  label?: string;
  accept?: string;
  onUploaded: (publicUrl: string, result: UploadResult) => void;
  existingUrl?: string | null;
  onClear?: () => void;
  className?: string;
}

export function FileUploadButton({
  scope,
  refId,
  label = '上传文件',
  accept,
  onUploaded,
  existingUrl,
  onClear,
  className = '',
}: Props) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState<string | null>(null);

  const handlePick = () => inputRef.current?.click();

  const handleFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);
    setUploading(true);
    setProgress(0);
    try {
      const r = await uploadsApi.upload({
        scope,
        refId,
        file,
        onProgress: (p) => setProgress(p.percent),
      });
      onUploaded(r.publicUrl ?? '', r);
      setProgress(100);
    } catch (err: any) {
      setError(err?.message ?? '上传失败');
    } finally {
      setUploading(false);
      if (inputRef.current) inputRef.current.value = '';
    }
  };

  return (
    <div className={`flex flex-col gap-1.5 ${className}`}>
      <div className="flex items-center gap-2">
        <input
          ref={inputRef}
          type="file"
          accept={accept}
          onChange={handleFile}
          className="hidden"
        />
        <button
          type="button"
          onClick={handlePick}
          disabled={uploading}
          className="inline-flex items-center gap-1.5 rounded-full bg-neutral-900 px-3.5 py-1.5 text-xs font-semibold text-neutral-0 hover:bg-neutral-800 transition-colors disabled:opacity-50"
        >
          <Upload className="w-3.5 h-3.5" />
          {uploading ? `上传中 ${progress}%` : label}
        </button>
        {existingUrl && onClear && (
          <button
            type="button"
            onClick={onClear}
            className="inline-flex items-center gap-1 rounded-full border border-neutral-200 bg-neutral-0 px-3 py-1.5 text-xs font-medium text-neutral-700 hover:bg-neutral-50 hover:text-neutral-900 transition-colors"
            title="清除当前 URL"
          >
            <X className="w-3 h-3" />
            清除
          </button>
        )}
      </div>
      {uploading && (
        <div className="h-1.5 rounded-full bg-neutral-100 overflow-hidden">
          <div
            className="h-full rounded-full bg-brand-700 transition-[width]"
            style={{ width: `${progress}%` }}
          />
        </div>
      )}
      {existingUrl && !uploading && (
        <div className="flex items-center gap-1 text-xs text-success-700">
          <Check className="w-3.5 h-3.5" /> 已上传: {existingUrl.split('/').pop()}
        </div>
      )}
      {error && (
        <div className="text-xs text-danger-700">{error}</div>
      )}
    </div>
  );
}
