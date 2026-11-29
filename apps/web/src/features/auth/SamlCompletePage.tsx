import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Loader2, TriangleAlert } from 'lucide-react';
import { AuthShell } from '../../components/auth/AuthShell';
import { consumeOAuthLoginFrom, readOAuthLoginFrom, safeLoginReturnTo } from '../../lib/auth/oauthCallback';
import { api } from '../../lib/api';
import { useAuthStore, type AuthUser } from '../../stores/authStore';

interface SamlCompleteResponse {
  returnTo?: string | null;
  accessToken: string;
  user: AuthUser;
}

/**
 * SAML 登录完成页
 *
 * 企业 IdP 的断言由后端 ACS 端点(`POST /api/v1/auth/sso/saml/acs`)校验,
 * 成功后签发一个**一次性票据**并 302 回到本页。票据不是凭据 —— 它只能用一次、
 * 2 分钟过期。
 *
 * 这里在**同站**把票据换成正常的 accessToken + user;同站的响应才能把
 * Refresh Cookie(SameSite=Strict)种下,后续会话才立得住。
 */
export function SamlCompletePage() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const started = useRef(false);
  const [returnTo] = useState(readOAuthLoginFrom);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (started.current) return;
    started.current = true;

    const ticket = params.get('ticket');
    if (!ticket) {
      setError('缺少企业单点登录票据，请重新登录');
      return;
    }

    void api
      .post<SamlCompleteResponse>('/api/v1/auth/sso/saml/complete', { ticket })
      .then(({ data }) => {
        useAuthStore.getState().setAuth(data.user, data.accessToken);
        const storedFrom = consumeOAuthLoginFrom();
        const from = safeLoginReturnTo(data.returnTo) ?? storedFrom;
        const target = data.user.passwordResetRequired
          ? '/dashboard/settings/bindings?change-password=required'
          : from ?? (data.user.role === 'admin' ? '/admin' : '/');
        navigate(target, { replace: true });
      })
      .catch((err: unknown) => {
        const message = (err as { response?: { data?: { message?: string } } })
          ?.response?.data?.message;
        setError(message || '企业单点登录失败，请返回登录页重试');
      });
  }, [navigate, params]);

  return (
    <AuthShell>
      <div className="py-8 text-center">
        {error ? (
          <>
            <TriangleAlert className="mx-auto h-10 w-10 text-danger-700" />
            <h1 className="mt-4 text-xl font-bold text-neutral-900">企业单点登录失败</h1>
            <p className="mt-2 text-sm text-neutral-600">{error}</p>
            <Link
              to={returnTo ? `/auth/login?from=${encodeURIComponent(returnTo)}` : '/auth/login'}
              className="mt-6 inline-flex min-h-11 items-center justify-center rounded-full bg-brand-700 px-6 py-2.5 text-sm font-semibold text-ink-fg hover:bg-brand-900 transition-colors"
            >
              返回登录
            </Link>
          </>
        ) : (
          <>
            <Loader2 className="mx-auto h-10 w-10 animate-spin text-brand-700" />
            <h1 className="mt-4 text-xl font-bold text-neutral-900">正在完成企业单点登录</h1>
            <p className="mt-2 text-sm text-neutral-600">请稍候，不要关闭此页面</p>
          </>
        )}
      </div>
    </AuthShell>
  );
}
