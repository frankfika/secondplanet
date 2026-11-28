/**
 * AdminLayout — 死代码清理 (P2-2)
 *
 * 之前有一段 `md:hidden` 的「移动端横滑导航胶囊」嵌在 `hidden md:block` 的容器里 ——
 * 父容器在 < md 直接 display:none, 子元素再写 md:hidden 也永远看不见,
 * 属于任何视口都看不到的死代码。
 *
 * 手册 F-52 的既定设计是「移动端视口由 AdminLayout 展示 MobileBlocked 桌面访问提示页」,
 * 所以这里只删死代码, MobileBlocked 拦截页保留。
 */
import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { AdminLayout } from './AdminLayout';

function renderLayout() {
  return render(
    <MemoryRouter initialEntries={['/admin/dashboard']}>
      <AdminLayout>
        <div>后台内容</div>
      </AdminLayout>
    </MemoryRouter>,
  );
}

describe('AdminLayout', () => {
  it('保留 MobileBlocked 桌面访问拦截页(手册 F-52 既定设计)', () => {
    renderLayout();
    expect(screen.getByRole('heading', { name: '请用桌面访问' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '复制当前链接到桌面浏览器' })).toBeInTheDocument();
  });

  it('删掉了永不显示的移动端横滑导航胶囊(aria-label=管理后台导航)', () => {
    renderLayout();
    expect(screen.queryByRole('navigation', { name: '管理后台导航' })).toBeNull();
  });

  it('桌面侧栏导航仍在', () => {
    renderLayout();
    const sidebar = screen.getByRole('navigation', { name: '管理后台侧栏' });
    expect(sidebar).toBeInTheDocument();
    expect(screen.getAllByRole('link', { name: '课程管理' }).length).toBeGreaterThan(0);
  });
});
