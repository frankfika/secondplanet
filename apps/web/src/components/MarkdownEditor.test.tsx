import { useState } from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { MarkdownEditor } from './MarkdownEditor';
import { MarkdownContent } from './MarkdownContent';
import { markdownSummary } from '../lib/markdownSummary';

function Editor({ initial = '' }: { initial?: string }) {
  const [value, setValue] = useState(initial);
  return <MarkdownEditor value={value} onChange={setValue} />;
}

describe('activity description editing', () => {
  it('formats selected text and previews the same content shown to participants', () => {
    render(<Editor initial="活动介绍" />);
    const textarea = screen.getByLabelText('活动介绍') as HTMLTextAreaElement;
    textarea.setSelectionRange(0, 4);
    fireEvent.click(screen.getByRole('button', { name: '加粗' }));
    expect(textarea.value).toBe('**活动介绍**');
    fireEvent.click(screen.getByRole('button', { name: '预览' }));
    expect(screen.getByText('活动介绍', { selector: 'strong' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '继续编辑' }));
    expect(screen.getByLabelText('活动介绍')).toHaveValue('**活动介绍**');
  });

  it('inserts an image from its URL and previews it', () => {
    render(<Editor />);
    fireEvent.click(screen.getByRole('button', { name: /^图片$/ }));
    fireEvent.change(screen.getByLabelText('图片地址'), { target: { value: 'https://example.com/poster.png' } });
    fireEvent.change(screen.getByLabelText('图片说明'), { target: { value: '活动海报' } });
    fireEvent.click(screen.getByRole('button', { name: '插入图片' }));
    fireEvent.click(screen.getByRole('button', { name: '预览' }));
    expect(screen.getByRole('img', { name: '活动海报' })).toHaveAttribute('src', 'https://example.com/poster.png');
  });

  it('appends imported Markdown without deleting existing content', async () => {
    render(<Editor initial="已有介绍" />);
    const file = new File(['## 赛程'], 'schedule.md', { type: 'text/markdown' });
    Object.defineProperty(file, 'text', { value: async () => '## 赛程' });
    fireEvent.change(screen.getByLabelText('导入活动介绍文稿'), { target: { files: [file] } });
    await waitFor(() => expect(screen.getByLabelText('活动介绍')).toHaveValue('已有介绍\n\n## 赛程'));
  });

  it('rejects unsupported imports while preserving current content', () => {
    render(<Editor initial="保留内容" />);
    fireEvent.change(screen.getByLabelText('导入活动介绍文稿'), { target: { files: [new File(['<p>内容</p>'], 'content.html')] } });
    expect(screen.getByRole('alert')).toHaveTextContent('.md 或 .txt');
    expect(screen.getByLabelText('活动介绍')).toHaveValue('保留内容');
  });
});

describe('activity description rendering', () => {
  it('preserves plain-text line breaks and renders lists', () => {
    const { container } = render(<MarkdownContent>{'第一行\n第二行\n\n- 项目一\n- 项目二'}</MarkdownContent>);
    expect(container.querySelector('p')).toHaveClass('whitespace-pre-line');
    expect(container.querySelector('p')?.textContent).toBe('第一行\n第二行');
    expect(screen.getAllByRole('listitem')).toHaveLength(2);
  });

  it('does not execute imported HTML or javascript links', () => {
    const { container } = render(<MarkdownContent>{'<script>alert(1)</script>\n\n[链接](javascript:alert%281%29)\n\n![图片](https://example.com/a.png)'}</MarkdownContent>);
    expect(container.querySelector('script')).toBeNull();
    expect(container.querySelector('a')?.getAttribute('href') ?? '').not.toMatch(/^javascript:/);
    expect(screen.getByRole('img')).toHaveAttribute('src', 'https://example.com/a.png');
  });

  it('produces readable card summaries from formatting and links', () => {
    expect(markdownSummary('## 活动介绍\n\n**欢迎**参与 [比赛](https://example.com)\n- 项目展示')).toBe('活动介绍 欢迎参与 比赛 项目展示');
  });
});
