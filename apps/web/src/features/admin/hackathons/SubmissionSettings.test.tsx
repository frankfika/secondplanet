import { useState } from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { defaultSubmissionConfig, SubmissionSettings } from './SubmissionSettings';

function Editor() {
  const [config, setConfig] = useState(defaultSubmissionConfig());
  return <SubmissionSettings config={config} deadline="" requirements="" saving={false} onConfigChange={setConfig} onDeadlineChange={vi.fn()} onRequirementsChange={vi.fn()} onSave={vi.fn()} />;
}

describe('SubmissionSettings', () => {
  it('defaults to optional materials and clears required when the field is hidden', () => {
    render(<Editor />);
    const required = screen.getByRole('checkbox', { name: 'Demo 链接必填' });
    expect(required).not.toBeChecked();
    fireEvent.click(required);
    expect(required).toBeChecked();
    fireEvent.click(screen.getByRole('checkbox', { name: '展示Demo 链接' }));
    expect(required).not.toBeChecked();
    expect(required).toBeDisabled();
  });

  it('keeps the save action available when submissions are disabled', () => {
    render(<Editor />);
    fireEvent.click(screen.getByRole('checkbox', { name: '开启作品提交' }));
    expect(screen.queryByRole('checkbox', { name: 'Demo 链接必填' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: '保存作品设置' })).toBeEnabled();
  });
  it('configures external video and cloud-drive materials with no upload controls', () => {
    render(<Editor />);
    expect(screen.getByRole('checkbox', { name: '展示视频链接' })).toBeChecked();
    expect(screen.getByRole('checkbox', { name: '展示网盘材料' })).toBeChecked();
    expect(screen.getByText(/网盘材料由参赛者填写分享链接及提取码/)).toBeInTheDocument();
    expect(screen.queryByText('作品附件')).not.toBeInTheDocument();
  });

});
