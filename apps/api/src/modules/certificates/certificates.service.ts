import {
  Injectable,
  NotFoundException,
  ConflictException,
  Logger,
  BadRequestException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { AuditLogService } from '../audit/audit-log.service';
import { IssueCertificateDto } from './certificates.dto';

/**
 * CertificatesService — P1-8 我的证书 + 证书页
 *
 *  5 public API:
 *    - findMyCertificates(userId, query)  -> 登录用户证书列表
 *    - findCertificateById(id)            -> 单条详情 (公开 / 验证用)
 *    - verifyCertificate(serial)          -> 公开 verify, 返 { valid, certificate?: ... }
 *    - issueCertificate(input)            -> 业务侧触发(course / degree / hackathon 完成)
 *    - revokeCertificate(id, userId)      -> 管理员撤销
 *
 *  serial number 格式: OCSG-{YEAR}-{TYPE}-{4位序号}
 *  - 序号是按 type + 年份的全局递增(用 max(seq) + 1, 同事务内串行化)
 *  - 全表 unique,失败抛 ConflictException
 *  - (userId, type, refId) 也唯一(P0-2): 并发签发只会有一张有效证书;
 *    撤销只作废这一张, 不会因为重复完成课时再生成一张新流水号证书(P0-3)
 */
@Injectable()
export class CertificatesService {
  private readonly logger = new Logger(CertificatesService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly auditLog: AuditLogService,
  ) {}

  /**
   * 当前用户的证书列表,按 issuedAt DESC。
   * 过滤 revoked 不显示(默认)。可选 type 过滤。
   */
  async findMyCertificates(userId: string, type?: string) {
    const where: {
      userId: string;
      revokedAt: null;
      type?: 'course' | 'degree' | 'hackathon';
    } = { userId, revokedAt: null };
    if (type && type !== 'all') where.type = type as 'course' | 'degree' | 'hackathon';

    const items = await this.prisma.certificate.findMany({
      where,
      orderBy: { issuedAt: 'desc' },
    });
    const hiddenCertificateRefs = await this.findPrivateCourseCertificateRefs(items);
    const visibleItems = items.filter(
      (certificate) => !hiddenCertificateRefs.has(`${certificate.type}:${certificate.refId}`),
    );

    // 加 holderName 给前端展示(避免前端再 join user)
    const userIds = Array.from(new Set(visibleItems.map((c) => c.userId)));
    const users = userIds.length
      ? await this.prisma.user.findMany({
          where: { id: { in: userIds } },
          select: { id: true, name: true, email: true },
        })
      : [];
    const userMap = new Map(users.map((u) => [u.id, u]));
    return visibleItems.map((c) => ({
      ...c,
      holderName: userMap.get(c.userId)?.name ?? null,
    }));
  }

  /**
   * 公开查单条证书,任何人都能看(证书本身就是公开证明)。
   * 返回时附 holderName, **不返回 email** (防止凭证书 ID 查持有人邮箱)。
   *
   * P2-02: 此前用 `...cert` 整行下发, 把 userId(持有人账号 id)与 metadata
   * (内部评分/名次等元数据)一起暴露给任意访问者。现在改用显式 select 白名单:
   *   - 公开视图: 只透出证书本身的展示字段, 不含 userId / metadata;
   *   - 归属方(证书持有人)或管理员: 额外透出 metadata, 保留详情页的能力;
   *   - userId 仅在 service 内部用于判定归属与查 holderName, 任何情况下都不进响应。
   */
  async findCertificateById(
    id: string,
    requester?: { userId?: string; role?: string },
  ) {
    const cert = await this.prisma.certificate.findUnique({
      where: { id },
      select: {
        id: true,
        type: true,
        refId: true,
        title: true,
        description: true,
        serialNumber: true,
        issuedAt: true,
        completedAt: true,
        imageUrl: true,
        verifyUrl: true,
        revokedAt: true,
        createdAt: true,
        updatedAt: true,
        // 仅供内部判定归属 / 查 holderName, 不进响应
        userId: true,
        metadata: true,
      },
    });
    if (!cert) throw new NotFoundException('Certificate not found');
    if (await this.isPrivateCourseCertificate(cert)) {
      throw new NotFoundException('Certificate not found');
    }
    const user = await this.prisma.user.findUnique({
      where: { id: cert.userId },
      select: { id: true, name: true },
    });
    const isOwner = !!requester?.userId && cert.userId === requester.userId;
    const isAdmin = requester?.role === 'admin';
    const { userId: _userId, metadata, ...publicCert } = cert;
    return {
      ...publicCert,
      ...(isOwner || isAdmin ? { metadata } : {}),
      holderName: user?.name ?? null,
      valid: cert.revokedAt === null,
    };
  }

  /**
   * 公开 verify 接口,通过 serial number 查证书。
   * 匿名可访问,用于证书验证页 /verify/:serial。
   * 返 { valid: true, certificate: {...} } 或 { valid: false, reason: 'revoked' | 'not_found' }
   */
  async verifyCertificate(serial: string) {
    const cert = await this.prisma.certificate.findUnique({
      where: { serialNumber: serial },
    });
    if (!cert) {
      return { valid: false as const, reason: 'not_found' as const };
    }
    if (await this.isPrivateCourseCertificate(cert)) {
      return { valid: false as const, reason: 'not_found' as const };
    }
    if (cert.revokedAt) {
      return {
        valid: false as const,
        reason: 'revoked' as const,
        certificate: { serialNumber: cert.serialNumber, revokedAt: cert.revokedAt },
      };
    }
    const user = await this.prisma.user.findUnique({
      where: { id: cert.userId },
      select: { name: true },
    });
    return {
      valid: true as const,
      certificate: {
        id: cert.id,
        serialNumber: cert.serialNumber,
        title: cert.title,
        type: cert.type,
        description: cert.description,
        issuedAt: cert.issuedAt,
        completedAt: cert.completedAt,
        verifyUrl: cert.verifyUrl,
        imageUrl: cert.imageUrl,
        holderName: user?.name ?? 'Anonymous',
      },
    };
  }

  /**
   * 业务侧触发签发。course / degree 完成后、hackathon 评审后调用。
   * serial 格式: OCSG-{YEAR}-{TYPE_UPPER}-{0001..N} (按 type + year 顺序递增)
   *
   * 幂等语义(P0-2 / P0-3):
   *   - 数据库层有 (userId, type, refId) 唯一约束, 同一 (用户, 类型, 关联对象)
   *     最多一张证书, 并发签发由唯一冲突兜底, 不会发出第二张。
   *   - 撤销语义 = "这张证书被撤销了, 但这个 (userId,type,refId) 的发证资格
   *     已经被使用过": 撤销后再次触发签发只返回那条已撤销的证书, 不会再生成
   *     一个新流水号的证书(否则管理员撤销对公开验证页就失效了)。
   *   - 课程尚未完成时不会走到这里, 因此不影响正常签发。
   */
  async issueCertificate(input: IssueCertificateDto) {
    if (input.type === 'course') {
      const course = await this.prisma.course.findUnique({
        where: { id: input.refId },
        select: { origin: true, visibility: true },
      });
      if (course?.origin === 'ai_personal' || course?.visibility !== 'public') {
        throw new BadRequestException('Private personal courses do not issue formal certificates');
      }
    }
    if (input.type === 'degree' && await this.degreeContainsPrivateCourse(input.refId)) {
      throw new BadRequestException('Degrees containing private courses do not issue certificates');
    }
    // 幂等: 同一 user + type + refId 只有一条证书(含已撤销的那条)
    const existing = await this.prisma.certificate.findUnique({
      where: {
        userId_type_refId: {
          userId: input.userId,
          type: input.type,
          refId: input.refId,
        },
      },
    });
    if (existing) return existing;

    // 签发本身自带重试:
    //   - 撞 (userId,type,refId) 唯一约束 → 并发重复签发, 返回既有证书
    //   - 撞 serialNumber @unique (P2002)      → 重新取流水号再试
    // 上层 (completeLesson) 不需要也不应该感知。
    const MAX_ISSUE_ATTEMPTS = 3;
    for (let attempt = 1; attempt <= MAX_ISSUE_ATTEMPTS; attempt++) {
      try {
        const serialNumber = await this.generateSerialNumber(input.type);
        const completedAt = input.completedAt ? new Date(input.completedAt) : new Date();

        const cert = await this.prisma.certificate.create({
          data: {
            userId: input.userId,
            type: input.type,
            refId: input.refId,
            title: input.title,
            description: input.description,
            serialNumber,
            completedAt,
            verifyUrl: `/verify/${serialNumber}`,
            metadata: input.metadata as object | undefined,
          },
        });

        await this.auditLog.log({
          userId: input.userId,
          action: 'certificate.issue',
          entity: 'Certificate',
          entityId: cert.id,
          details: {
            type: input.type,
            refId: input.refId,
            serialNumber,
          },
        });

        return cert;
      } catch (e: any) {
        if (e?.code === 'P2002') {
          // 并发签发: 另一条请求已经占了这个 (userId,type,refId) 位置
          const raced = await this.prisma.certificate.findUnique({
            where: {
              userId_type_refId: {
                userId: input.userId,
                type: input.type,
                refId: input.refId,
              },
            },
          });
          if (raced) return raced;
          if (attempt < MAX_ISSUE_ATTEMPTS) continue; // 流水号撞号 → 换号重试
        }
        throw e;
      }
    }
    throw new ConflictException('证书流水号生成冲突, 请重试');
  }

  /**
   * 撤销证书(管理员)。设置 revokedAt, 公开 verify 仍能查到但 valid=false。
   */
  async revokeCertificate(id: string, adminUserId: string) {
    const cert = await this.prisma.certificate.findUnique({ where: { id } });
    if (!cert) throw new NotFoundException('Certificate not found');
    if (cert.revokedAt) {
      throw new ConflictException('Certificate already revoked');
    }
    const updated = await this.prisma.certificate.update({
      where: { id },
      data: { revokedAt: new Date() },
    });
    await this.auditLog.log({
      userId: adminUserId,
      action: 'certificate.revoke',
      entity: 'Certificate',
      entityId: id,
      details: { serialNumber: cert.serialNumber },
    });
    return updated;
  }

  /**
   * 按 type + year 生成下一个序列号。
   * 实现: 查 type 开头且本年的最大序号, +1 拼接。
   * 简单实现, 不强串行(并发时极少数情况会撞 unique, prisma 抛 P2002 让 caller 重试)。
   */
  private async generateSerialNumber(type: string): Promise<string> {
    const year = new Date().getFullYear();
    const prefix = `OCSG-${year}-${type.toUpperCase()}-`;
    // 找同年同 type 的最大序号
    const last = await this.prisma.certificate.findFirst({
      where: { serialNumber: { startsWith: prefix } },
      orderBy: { serialNumber: 'desc' },
      select: { serialNumber: true },
    });
    let next = 1;
    if (last) {
      const lastSeq = parseInt(last.serialNumber.slice(prefix.length), 10);
      if (!isNaN(lastSeq)) next = lastSeq + 1;
    }
    return `${prefix}${String(next).padStart(4, '0')}`;
  }

  private async isPrivateCourseCertificate(certificate: { type: string; refId: string }) {
    if (certificate.type === 'degree') {
      return this.degreeContainsPrivateCourse(certificate.refId);
    }
    if (certificate.type !== 'course') return false;
    const course = await this.prisma.course.findUnique({
      where: { id: certificate.refId },
      select: { origin: true, visibility: true },
    });
    return course?.origin === 'ai_personal' || course?.visibility !== 'public';
  }

  private async findPrivateCourseCertificateRefs(
    certificates: Array<{ type: string; refId: string }>,
  ) {
    const courseIds = [
      ...new Set(
        certificates.flatMap((certificate) =>
          certificate.type === 'course' ? [certificate.refId] : [],
        ),
      ),
    ];
    const degreeIds = [
      ...new Set(
        certificates.flatMap((certificate) =>
          certificate.type === 'degree' ? [certificate.refId] : [],
        ),
      ),
    ];
    const courses = await this.prisma.course.findMany({
      where: {
        id: { in: courseIds },
        OR: [{ origin: 'ai_personal' }, { visibility: { not: 'public' } }],
      },
      select: { id: true },
    });
    const unsafeDegreeLinks = degreeIds.length
      ? await this.prisma.degreeCourse.findMany({
          where: {
            degreeId: { in: degreeIds },
            course: {
              OR: [
                { origin: 'ai_personal' },
                { visibility: { not: 'public' } },
                { status: { not: 'published' } },
              ],
            },
          },
          select: { degreeId: true },
        })
      : [];
    return new Set([
      ...courses.map((course) => `course:${course.id}`),
      ...unsafeDegreeLinks.map((link) => `degree:${link.degreeId}`),
    ]);
  }

  private async degreeContainsPrivateCourse(degreeId: string) {
    return !!(await this.prisma.degreeCourse.findFirst({
      where: {
        degreeId,
        course: {
          OR: [
            { origin: 'ai_personal' },
            { visibility: { not: 'public' } },
            { status: { not: 'published' } },
          ],
        },
      },
      select: { degreeId: true },
    }));
  }
}
