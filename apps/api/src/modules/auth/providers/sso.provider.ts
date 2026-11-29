import { Injectable, UnauthorizedException } from '@nestjs/common';
import { AuthProvider, AuthIdentity, AuthCredentials } from './auth-provider.types';
import { SAML } from '@node-saml/node-saml';
import { PrismaService } from '../../prisma/prisma.service';

/**
 * SSO Provider (SAML 2.0)
 *
 * 企业客户通常用 SAML 接 Okta / Azure AD / 自建 IdP。
 *
 * 实现要点:
 *   - 断言校验走 `@node-saml/node-saml` 的 `validatePostResponseAsync`,
 *     要求 IdP 签名断言与响应(`wantAssertionsSigned` / `wantAuthnResponseSigned`)。
 *   - 发起登录走 `getAuthorizeUrlAsync`:生成 AuthnRequest 并把 RelayState
 *     (即签名后的 state token)原样带给 IdP,ACS 回调时用于防 CSRF。
 *   - 本 provider 只有在 `AUTH_SSO_SAML_*` 四项配置齐全时才会被构造
 *     (见 `config/auth.config.ts` 的 `sso.saml` loader),否则根本不会出现在
 *     provider 列表里 —— 所以「未配置 = 不可用」是结构性的,不是运行时开关。
 */
@Injectable()
export class SsoProvider extends AuthProvider {
  readonly id = 'sso.saml' as const;
  readonly type = 'sso' as const;
  readonly enabled: boolean;
  private readonly saml: SAML;

  constructor(
    private readonly config: {
      entryPoint: string;
      issuer: string;
      callbackUrl: string;
      cert: string;
    },
    private readonly prisma: PrismaService,
  ) {
    super();
    this.enabled = true;
    this.saml = new SAML({
      entryPoint: config.entryPoint,
      issuer: config.issuer,
      callbackUrl: config.callbackUrl,
      idpCert: config.cert,
      wantAssertionsSigned: true,
      wantAuthnResponseSigned: true,
    });
  }

  /**
   * 生成 IdP 登录地址(SP-initiated)。
   *
   * RelayState 承载的是后端签名的 state token,IdP 会原样回传给 ACS,
   * ACS 再用它校验「这个断言确实是我们发起的登录流」—— SAML 场景下请求
   * 来自 IdP 域,不能靠 Origin/Referer 做 CSRF 防护,只能靠这个一次性 state。
   */
  async createAuthorizationUrl(state: string): Promise<string> {
    return this.saml.getAuthorizeUrlAsync(state, { additionalParams: {} });
  }

  async verify(credentials: AuthCredentials): Promise<AuthIdentity> {
    // SAML 实现待下一刀,这一层先 fail-fast,避免静默"接通了"假象
    const { samlResponse } = credentials as { samlResponse?: string };
    if (!samlResponse) {
      throw new UnauthorizedException('Missing SAML response');
    }

    try {
      const result = await this.saml.validatePostResponseAsync({ SAMLResponse: samlResponse });
      const profile = result.profile as Record<string, unknown>;
      const email = String(profile.email ?? profile.mail ?? profile['http://schemas.xmlsoap.org/ws/2005/05/identity/claims/emailaddress'] ?? '');
      const providerUserId = String(profile.nameID ?? profile['http://schemas.xmlsoap.org/ws/2005/05/identity/claims/nameidentifier'] ?? '');
      if (!email || !providerUserId) throw new Error('required claims missing');
      const name = String(profile.displayName ?? profile['http://schemas.xmlsoap.org/ws/2005/05/identity/claims/name'] ?? email);
      return { providerUserId, profile: { email, name, raw: profile } };
    } catch {
      throw new UnauthorizedException('Invalid SAML response');
    }
  }

  async link(userId: string, credentials: AuthCredentials): Promise<void> {
    const identity = await this.verify(credentials);
    const existing = await this.prisma.userProviderAccount.findUnique({ where: { provider_providerUserId: { provider: this.id, providerUserId: identity.providerUserId } } });
    if (existing && existing.userId !== userId) throw new UnauthorizedException('This SSO account is already linked');
    if (!existing) await this.prisma.userProviderAccount.create({ data: { userId, provider: this.id, providerUserId: identity.providerUserId, email: identity.profile.email, displayName: identity.profile.name, profile: identity.profile.raw as any } });
  }

  describe() {
    return { id: this.id, label: 'Enterprise SSO (SAML)', type: this.type };
  }
}
