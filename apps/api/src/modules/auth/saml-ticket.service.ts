/**
 * SamlTicketService —— SAML 登录的一次性票据
 *
 * ## 为什么需要它
 *
 * SAML 2.0 的标准流程是浏览器跳转:
 *   1. 前端 → `GET /auth/sso.saml/start` → 302 到企业 IdP
 *   2. 用户在 IdP 完成认证 → IdP 以 HTTP-POST binding 把断言 POST 回
 *      ACS(`POST /auth/sso/saml/acs`)
 *   3. ACS 建好会话后要跳回前端
 *
 * 第 2 步是**跨站**的:请求来自 IdP 域。而 Refresh Cookie 在生产是
 * `SameSite=Strict` + `Path=/api/v1/auth` —— 跨站导航不会带上它,前端在
 * 第 3 步之后拿不到任何凭据,登录就"成功了但没登上"。
 *
 * 所以 ACS 不能把凭据放在跳转 URL 里(会进浏览器历史 / Referer),也不能指望
 * Cookie 跨站。这里用一个**一次性票据**把两段拆开:
 *
 *   ACS(跨站 POST)→ 签发 ticket → 302 到前端 `/auth/sso/saml/complete?ticket=xxx`
 *   → 前端用 ticket 调 `POST /auth/sso/saml/complete`(同站 XHR)→ 换回
 *     accessToken + user,并在同站响应里种下 Refresh Cookie
 *
 * ticket 本身不是凭据:它是一次性的、2 分钟过期、存放在 Redis 里。
 */
import { Injectable } from '@nestjs/common';
import { RedisService } from '../../common/redis/redis.service';

export interface SamlTicketPayload {
  accessToken: string;
  refreshToken: string;
  userId: string;
}

const TICKET_PREFIX = 'auth:sso:saml:ticket:';
/** 票据有效期 —— 够用户从 IdP 跳回来,又不至于长期可用 */
const TICKET_TTL_SECONDS = 120;

@Injectable()
export class SamlTicketService {
  constructor(private readonly redis: RedisService) {}

  async issue(payload: SamlTicketPayload): Promise<string> {
    const ticket = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}-${Math.random()
      .toString(36)
      .slice(2)}`;
    await this.redis.getClient().set(
      `${TICKET_PREFIX}${ticket}`,
      JSON.stringify(payload),
      'EX',
      TICKET_TTL_SECONDS,
    );
    return ticket;
  }

  /**
   * 兑换票据 —— 一次性。
   *
   * 用 Redis 的 `GETDEL`(6.2+)而不是 `GET` 再 `DEL`:后者不是原子的,
   * 两个并发请求可能都在对方删除之前读到同一张票据,票据就会被兑换两次。
   * CI 与生产都跑 Redis 7,`GETDEL` 一定可用。
   *
   * 无论兑换成功与否都立即删除(不存在则视为已用尽)。
   */
  async redeem(ticket: string): Promise<SamlTicketPayload | null> {
    if (!ticket || ticket.length > 200) return null;
    const key = `${TICKET_PREFIX}${ticket}`;
    const raw = await this.redis.getClient().getdel(key);
    if (!raw) return null;
    try {
      const parsed = JSON.parse(raw) as SamlTicketPayload;
      if (!parsed.accessToken || !parsed.refreshToken || !parsed.userId) return null;
      return parsed;
    } catch {
      return null;
    }
  }
}
