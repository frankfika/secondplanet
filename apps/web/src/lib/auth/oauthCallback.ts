interface OAuthStatePayload {
  providerId?: unknown;
  purpose?: unknown;
}

function decodeOAuthState(state: string): OAuthStatePayload | null {
  try {
    const payload = state.split('.')[1];
    if (!payload) return null;
    const normalized = payload.replace(/-/g, '+').replace(/_/g, '/');
    const padded = normalized.padEnd(Math.ceil(normalized.length / 4) * 4, '=');
    return JSON.parse(atob(padded)) as OAuthStatePayload;
  } catch {
    return null;
  }
}

export function providerFromOAuthState(state: string): string | null {
  const decoded = decodeOAuthState(state);
  return typeof decoded?.providerId === 'string' && /^oauth\.[a-z0-9_-]+$/i.test(decoded.providerId)
    ? decoded.providerId
    : null;
}

/**
 * This payload hint only selects the callback endpoint. The API verifies the
 * signed state, its purpose, provider, user and expiry before linking.
 */
export function isOAuthLinkState(state: string, providerId: string): boolean {
  const decoded = decodeOAuthState(state);
  return decoded?.providerId === providerId && decoded.purpose === 'oauth-link-state';
}

const OAUTH_LINK_PROVIDER_KEY = 'secondplanet.oauth-link-provider';

export function markOAuthLink(providerId: string) {
  try {
    window.sessionStorage.setItem(OAUTH_LINK_PROVIDER_KEY, providerId);
  } catch {
    // Privacy modes may disable sessionStorage; the backend still validates state.
  }
}

export function consumeOAuthLink(providerId: string): boolean {
  try {
    const linkedProvider = window.sessionStorage.getItem(OAUTH_LINK_PROVIDER_KEY);
    window.sessionStorage.removeItem(OAUTH_LINK_PROVIDER_KEY);
    return linkedProvider === providerId;
  } catch {
    return false;
  }
}

export function clearOAuthLink() {
  try {
    window.sessionStorage.removeItem(OAUTH_LINK_PROVIDER_KEY);
  } catch {
    // Ignore storage failures.
  }
}

// OAuth 登录前的落地路径(如 /hackathons/:id?register=1)。
// state 由后端签名不可注入, 这里用 sessionStorage 旁路带回, 回到本站后消费。
const OAUTH_LOGIN_FROM_KEY = 'secondplanet.oauth-login-from';

export function markOAuthLoginFrom(from: string) {
  try {
    window.sessionStorage.setItem(OAUTH_LOGIN_FROM_KEY, from);
  } catch {
    // Privacy modes may disable sessionStorage; login still works, just lands on /.
  }
}

export function safeLoginReturnTo(from: unknown): string | null {
  return typeof from === 'string' && from.length <= 4096 &&
    from.startsWith('/') && !from.startsWith('//') &&
    !/[\\\u0000-\u0020\u007f]/.test(from) &&
    !/%(?:2f|5c|0[0-9a-f]|1[0-9a-f]|7f)/i.test(from.split(/[?#]/)[0])
    ? from
    : null;
}

/** Preserve the destination while an authorization error is being retried. */
export function readOAuthLoginFrom(): string | null {
  try {
    const from = window.sessionStorage.getItem(OAUTH_LOGIN_FROM_KEY);
    return safeLoginReturnTo(from);
  } catch {
    return null;
  }
}

/** Read and clear the destination after successful authentication. */
export function consumeOAuthLoginFrom(): string | null {
  try {
    const from = readOAuthLoginFrom();
    window.sessionStorage.removeItem(OAUTH_LOGIN_FROM_KEY);
    return from;
  } catch {
    return null;
  }
}
