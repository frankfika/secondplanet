import { useRef, useState, type ChangeEvent } from 'react';
import { MarkdownContent } from './MarkdownContent';

interface Props {
  value: string;
  onChange: (value: string) => void;
  label?: string;
  id?: string;
  disabled?: boolean;
  required?: boolean;
}

export function MarkdownEditor({ value, onChange, label = '活动介绍', id = 'markdown-content', disabled = false, required = false }: Props) {
  const editor = useRef<HTMLTextAreaElement>(null);
  const importer = useRef<HTMLInputElement>(null);
  const [preview, setPreview] = useState(false);
  const [error, setError] = useState('');
  const [attachment, setAttachment] = useState<'link' | 'image' | null>(null);
  const [url, setUrl] = useState('');
  const [caption, setCaption] = useState('');

  function insert(before: string, after = '', placeholder = '文字') {
    const start = editor.current?.selectionStart ?? value.length;
    const end = editor.current?.selectionEnd ?? value.length;
    const selection = value.slice(start, end) || placeholder;
    onChange(value.slice(0, start) + before + selection + after + value.slice(end));
    requestAnimationFrame(() => {
      editor.current?.focus();
      editor.current?.setSelectionRange(start + before.length, start + before.length + selection.length);
    });
  }

  async function importText(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    if (!/\.(md|txt)$/i.test(file.name) || file.size > 1024 * 1024) {
      setError('请选择不超过 1 MB 的 .md 或 .txt 文件');
      return;
    }
    try {
      const text = await file.text();
      onChange(value.trim() ? `${value}\n\n${text}` : text);
      setError('');
      setPreview(false);
    } catch {
      setError('文件读取失败，请重试');
    }
  }

  return (
    <div className="space-y-2">
      <label htmlFor={id} className="block text-xs font-semibold text-neutral-800">{label}{required && ' *'}</label>
      <div className="overflow-hidden rounded-xl border border-neutral-300 bg-neutral-0">
        <div className="flex flex-wrap items-center gap-1 border-b border-neutral-200 bg-neutral-50 p-2">
          {[
            { label: '标题', before: '\n## ', after: '', placeholder: '标题' },
            { label: '加粗', before: '**', after: '**', placeholder: '重点文字' },
            { label: '列表', before: '\n- ', after: '', placeholder: '列表项' },
          ].map((item) => <button key={item.label} type="button" disabled={disabled || preview} onClick={() => insert(item.before, item.after, item.placeholder)} className="rounded px-2 py-1 text-xs hover:bg-neutral-200 disabled:opacity-40">{item.label}</button>)}
          {(['link', 'image'] as const).map((kind) => <button key={kind} type="button" disabled={disabled || preview} onClick={() => { setAttachment(kind); setUrl(''); setCaption(''); setError(''); }} className="rounded px-2 py-1 text-xs hover:bg-neutral-200 disabled:opacity-40">{kind === 'link' ? '链接' : '图片'}</button>)}
          <button type="button" disabled={disabled} onClick={() => importer.current?.click()} className="rounded px-2 py-1 text-xs hover:bg-neutral-200 disabled:opacity-40">导入文稿</button>
          <input ref={importer} type="file" accept=".md,.txt,text/plain,text/markdown" aria-label="导入活动介绍文稿" className="hidden" onChange={importText} disabled={disabled} />
          <button type="button" aria-pressed={preview} onClick={() => setPreview(!preview)} className="ml-auto rounded px-2 py-1 text-xs font-semibold text-brand-700 hover:bg-neutral-200">{preview ? '继续编辑' : '预览'}</button>
        </div>
        {attachment && !preview && <div className="space-y-2 border-b border-neutral-200 p-3">
          <label className="block text-xs">{attachment === 'image' ? '图片地址' : '链接地址'}<input type="url" value={url} disabled={disabled} onChange={(event) => setUrl(event.target.value)} placeholder="https://..." className="mt-1 block w-full rounded border border-neutral-300 p-2 text-sm" /></label>
          <label className="block text-xs">{attachment === 'image' ? '图片说明' : '链接文字'}<input value={caption} disabled={disabled} onChange={(event) => setCaption(event.target.value)} className="mt-1 block w-full rounded border border-neutral-300 p-2 text-sm" /></label>
          <div className="flex gap-3 text-xs"><button type="button" disabled={disabled} onClick={() => {
            try {
              const parsed = new URL(url);
              if (!['https:', 'http:'].includes(parsed.protocol)) throw new Error('unsupported URL');
              const safeCaption = caption.replace(/[\[\]\\]/g, '\\$&');
              insert(attachment === 'image' ? '![' : '[', `](<${parsed.href.replace(/>/g, '%3E')}>)`, safeCaption || (attachment === 'image' ? '图片' : '链接'));
              setAttachment(null);
              setError('');
            } catch { setError('请输入有效的 http:// 或 https:// 地址'); }
          }} className="font-semibold text-brand-700">插入{attachment === 'image' ? '图片' : '链接'}</button><button type="button" onClick={() => setAttachment(null)}>取消</button></div>
        </div>}
        {preview ? <div className="min-h-48 p-4">{value ? <MarkdownContent>{value}</MarkdownContent> : <p className="text-sm text-neutral-500">尚未填写内容</p>}</div> : <textarea ref={editor} id={id} value={value} disabled={disabled} required={required} onChange={(event) => onChange(event.target.value)} className="block min-h-48 w-full resize-y bg-transparent p-4 text-sm leading-relaxed outline-none focus:ring-2 focus:ring-inset focus:ring-brand-500/30" />}
      </div>
      <p className="text-xs text-neutral-500">支持标题、列表、链接和图片。可粘贴 Markdown，或导入 .md / .txt 文稿追加到当前内容。</p>
      {error && <p role="alert" className="text-xs text-danger-700">{error}</p>}
    </div>
  );
}
