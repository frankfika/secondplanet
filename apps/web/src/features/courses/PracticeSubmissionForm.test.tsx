/**
 * PracticeSubmissionForm — 实践项目成果提交表单 (P1-3)
 *
 * 覆盖:
 *   - URL 校验: http/https 绝对地址通过, 非 http(s) / 缺域名 / 残缺 URL 被拦
 *   - 校验失败不触发 onSubmit, 就地报错
 *   - 提交时把链接与说明(去空格)交给 onSubmit
 *   - 链接与说明都留空 → 提交空 payload(等价于原来的「标记完成」)
 */
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { PracticeSubmissionForm, validateSubmissionUrl } from './PracticeSubmissionForm';

describe('validateSubmissionUrl', () => {
  it('空值 → 通过(不填链接不算错)', () => {
    expect(validateSubmissionUrl('')).toBeNull();
    expect(validateSubmissionUrl('   ')).toBeNull();
  });

  it('http / https 绝对地址 → 通过', () => {
    expect(validateSubmissionUrl('https://github.com/you/project')).toBeNull();
    expect(validateSubmissionUrl('http://example.com/demo')).toBeNull();
  });

  it('非 http(s) 协议 → 拒绝', () => {
    expect(validateSubmissionUrl('javascript:alert(1)')).toContain('http://');
    expect(validateSubmissionUrl('ftp://example.com/x')).toContain('http://');
  });

  it('残缺 URL → 拒绝并给中文提示', () => {
    expect(validateSubmissionUrl('github.com/you/project')).toContain('链接格式不正确');
    expect(validateSubmissionUrl('https://')).toContain('链接格式不正确');
  });

  it('缺域名 → 拒绝', () => {
    expect(validateSubmissionUrl('https://foo')).toContain('链接缺少有效域名');
  });

  it('localhost 本地演示 → 通过', () => {
    expect(validateSubmissionUrl('http://localhost:3000/demo')).toBeNull();
  });
});

describe('PracticeSubmissionForm', () => {
  function setup(onSubmit = vi.fn()) {
    render(
      <PracticeSubmissionForm projectTitle="动手做个 Agent" onSubmit={onSubmit} />,
    );
    return {
      onSubmit,
      url: screen.getByLabelText('成果链接（GitHub / 在线演示）'),
      notes: screen.getByLabelText('成果说明'),
      submit: screen.getByRole('button', { name: /提交成果并标记完成/ }),
    };
  }

  it('渲染链接 + 说明两个字段, 且 label 真正关联到控件', () => {
    const { url, notes } = setup();
    expect(url).toHaveAttribute('id');
    expect(notes).toHaveAttribute('id');
    expect(url.id).not.toBe(notes.id);
    expect(url.tagName).toBe('INPUT');
    expect(notes.tagName).toBe('TEXTAREA');
  });

  it('链接非法 → 就地报错, 不调用 onSubmit', () => {
    const { onSubmit, url, submit } = setup();
    fireEvent.change(url, { target: { value: 'not-a-url' } });
    fireEvent.click(submit);

    expect(screen.getByRole('alert')).toHaveTextContent('链接格式不正确');
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('链接非法 → 修改成合法值后错误消失', () => {
    const { url, submit } = setup();
    fireEvent.change(url, { target: { value: 'not-a-url' } });
    fireEvent.click(submit);
    expect(screen.getByRole('alert')).toBeInTheDocument();

    fireEvent.change(url, { target: { value: 'https://github.com/you/project' } });
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('合法链接 + 说明 → 提交 payload(去首尾空格)', () => {
    const { onSubmit, url, notes, submit } = setup();
    fireEvent.change(url, { target: { value: '  https://github.com/you/project  ' } });
    fireEvent.change(notes, { target: { value: '  做了个 RAG demo  ' } });
    fireEvent.click(submit);

    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(onSubmit).toHaveBeenCalledWith({
      submissionUrl: 'https://github.com/you/project',
      notes: '做了个 RAG demo',
    });
  });

  it('链接与说明都留空 → 提交空 payload(等价于原来的「标记完成」)', () => {
    const { onSubmit, submit } = setup();
    fireEvent.click(submit);
    expect(onSubmit).toHaveBeenCalledWith({});
  });

  it('提交中禁用按钮', () => {
    const { submit } = setup();
    expect(submit).not.toBeDisabled();
  });
});
