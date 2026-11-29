import { AuthController } from './auth.controller';

describe('AuthController', () => {
  const authService = {
    refresh: jest.fn(),
    logout: jest.fn(),
    authenticate: jest.fn(),
    getUserForSession: jest.fn(),
  };
  const passwordResetService = {};
  const samlTickets = {
    issue: jest.fn(),
    redeem: jest.fn(),
  };
  const controller = new AuthController(
    authService as never,
    passwordResetService as never,
    samlTickets as never,
  );

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('treats a missing refresh cookie as a normal anonymous session', async () => {
    const response = { cookie: jest.fn() };

    await expect(
      controller.refresh({ cookies: {} } as never, response as never),
    ).resolves.toEqual({ accessToken: null, user: null });
    expect(authService.refresh).not.toHaveBeenCalled();
    expect(response.cookie).not.toHaveBeenCalled();
  });

  it('refreshes and rotates a supplied session cookie', async () => {
    authService.refresh.mockResolvedValue({
      accessToken: 'access-token',
      refreshToken: 'next-refresh-token',
      user: { id: 'user-1' },
    });
    const response = { cookie: jest.fn() };

    await expect(
      controller.refresh(
        { cookies: { refresh_token: 'current-refresh-token' } } as never,
        response as never,
      ),
    ).resolves.toEqual({ accessToken: 'access-token', user: { id: 'user-1' } });
    expect(authService.refresh).toHaveBeenCalledWith('current-refresh-token');
    expect(response.cookie).toHaveBeenCalledWith(
      'refresh_token',
      'next-refresh-token',
      expect.objectContaining({ httpOnly: true, path: '/api/v1/auth' }),
    );
  });

  it('clears the refresh cookie with matching attributes on logout', async () => {
    const response = { clearCookie: jest.fn() };

    await expect(
      controller.logout({ cookies: { refresh_token: 'tok-1' } } as never, response as never),
    ).resolves.toEqual({ message: 'Logged out' });

    expect(authService.logout).toHaveBeenCalledWith('tok-1');
    expect(response.clearCookie).toHaveBeenCalledWith(
      'refresh_token',
      expect.objectContaining({
        httpOnly: true,
        path: '/api/v1/auth',
        sameSite: expect.stringMatching(/^(lax|strict)$/),
      }),
    );
  });

  it('returns the verified login destination with the local session', async () => {
    const returnTo = '/hackathons/h1?invite=abc&register=1';
    authService.authenticate.mockResolvedValue({
      accessToken: 'access-token', refreshToken: 'refresh-token',
      user: { id: 'user-1' }, returnTo,
    });
    const response = { cookie: jest.fn() };
    await expect(controller.callback('oauth.google', { code: 'code', state: 'state' } as never, response as never))
      .resolves.toEqual({ accessToken: 'access-token', user: { id: 'user-1' }, returnTo });
  });

  describe('SAML 单点登录', () => {
    it('ACS 校验断言后签发一次性票据,并 302 回前端完成页', async () => {
      authService.authenticate.mockResolvedValue({
        accessToken: 'access-token',
        refreshToken: 'refresh-token',
        user: { id: 'user-1' },
      });
      samlTickets.issue.mockResolvedValue('ticket-123');
      const response = { redirect: jest.fn() };

      await controller.samlAssertionConsumerService(
        { SAMLResponse: 'base64-assertion', RelayState: 'signed-state' } as never,
        response as never,
      );

      expect(authService.authenticate).toHaveBeenCalledWith('sso.saml', {
        samlResponse: 'base64-assertion',
        state: 'signed-state',
      });
      expect(samlTickets.issue).toHaveBeenCalledWith({
        accessToken: 'access-token',
        refreshToken: 'refresh-token',
        userId: 'user-1',
      });
      expect(response.redirect).toHaveBeenCalledWith(
        expect.stringContaining('/auth/sso/saml/complete?ticket=ticket-123'),
      );
    });

    it('断言校验失败时不泄露细节,只回一个失败标记', async () => {
      authService.authenticate.mockRejectedValue(new Error('Invalid SAML response'));
      const response = { redirect: jest.fn() };

      await controller.samlAssertionConsumerService(
        { SAMLResponse: 'bad', RelayState: 'state' } as never,
        response as never,
      );

      expect(samlTickets.issue).not.toHaveBeenCalled();
      expect(response.redirect).toHaveBeenCalledWith(expect.stringContaining('sso=failed'));
    });

    it('将已验证的活动路径从 SAML 断言传递到会话兑换', async () => {
      const returnTo = '/hackathons/h1?invite=abc&register=1';
      authService.authenticate.mockResolvedValue({
        accessToken: 'access-token', refreshToken: 'refresh-token',
        user: { id: 'user-1' }, returnTo,
      });
      samlTickets.issue.mockResolvedValue('ticket-context');
      await controller.samlAssertionConsumerService(
        { SAMLResponse: 'assertion', RelayState: 'signed-state' },
        { redirect: jest.fn() } as never,
      );
      expect(samlTickets.issue).toHaveBeenCalledWith(expect.objectContaining({ returnTo }));
      samlTickets.redeem.mockResolvedValue({
        accessToken: 'access-token', refreshToken: 'refresh-token', userId: 'user-1', returnTo,
      });
      authService.getUserForSession.mockResolvedValue({ id: 'user-1' });
      await expect(controller.samlComplete({ ticket: 'ticket-context' }, { cookie: jest.fn() } as never))
        .resolves.toEqual({ accessToken: 'access-token', user: { id: 'user-1' }, returnTo });
    });

    it('缺少断言时直接回到登录页', async () => {
      const response = { redirect: jest.fn() };

      await controller.samlAssertionConsumerService({} as never, response as never);

      expect(authService.authenticate).not.toHaveBeenCalled();
      expect(response.redirect).toHaveBeenCalledWith(
        expect.stringContaining('sso=missing_response'),
      );
    });

    it('票据兑换成功时换回会话并种下 refresh cookie', async () => {
      samlTickets.redeem.mockResolvedValue({
        accessToken: 'access-token',
        refreshToken: 'refresh-token',
        userId: 'user-1',
      });
      authService.getUserForSession.mockResolvedValue({
        id: 'user-1',
        email: 'sso@example.com',
        name: 'SSO User',
        role: 'student',
        passwordResetRequired: false,
      });
      const response = { cookie: jest.fn() };

      await expect(
        controller.samlComplete({ ticket: 'ticket-123' } as never, response as never),
      ).resolves.toEqual({
        accessToken: 'access-token',
        user: {
          id: 'user-1',
          email: 'sso@example.com',
          name: 'SSO User',
          role: 'student',
          passwordResetRequired: false,
        },
      });
      expect(samlTickets.redeem).toHaveBeenCalledWith('ticket-123');
      expect(response.cookie).toHaveBeenCalledWith(
        'refresh_token',
        'refresh-token',
        expect.objectContaining({ httpOnly: true, path: '/api/v1/auth' }),
      );
    });

    it('票据无效时拒绝,不让任何会话被建立', async () => {
      samlTickets.redeem.mockResolvedValue(null);
      const response = { cookie: jest.fn() };

      await expect(
        controller.samlComplete({ ticket: 'expired' } as never, response as never),
      ).rejects.toThrow('Invalid or expired SSO ticket');
      expect(response.cookie).not.toHaveBeenCalled();
    });
  });
});
