import { CertificatesService } from './certificates.service';
import { BadRequestException } from '@nestjs/common';

describe('CertificatesService', () => {
  const auditLog = { log: jest.fn().mockResolvedValue(undefined) };

  beforeEach(() => jest.clearAllMocks());

  // P0-3: 撤销语义 = "这张证书被撤销了, 但这个 (userId,type,refId) 的发证
  // 资格已被使用过" —— 撤销后不得通过重复完成课时再生成一张新流水号证书。
  it('does not reissue a new certificate after the existing one was revoked', async () => {
    const revoked = {
      id: 'revoked-cert',
      serialNumber: 'OCSG-2026-DEGREE-0001',
      revokedAt: new Date(),
    };
    const prisma = {
      degreeCourse: { findFirst: jest.fn().mockResolvedValue(null) },
      certificate: {
        findUnique: jest.fn().mockResolvedValue(revoked),
        create: jest.fn(),
      },
    };
    const service = new CertificatesService(prisma as never, auditLog as never);

    const result = await service.issueCertificate({
      userId: 'user-1',
      type: 'degree',
      refId: 'degree-1',
      title: 'Degree certificate',
    });

    expect(result).toBe(revoked);
    expect(prisma.certificate.create).not.toHaveBeenCalled();
    // 幂等查询按 (userId,type,refId) 走唯一键, 不再按 revokedAt 过滤
    expect(prisma.certificate.findUnique).toHaveBeenCalledWith({
      where: {
        userId_type_refId: { userId: 'user-1', type: 'degree', refId: 'degree-1' },
      },
    });
  });

  // P0-2: 数据库有 (userId,type,refId) 唯一约束, 并发签发只会有一张证书。
  it('returns the existing certificate when a concurrent issue hits the unique constraint', async () => {
    const raced = {
      id: 'raced-cert',
      serialNumber: 'OCSG-2026-DEGREE-0002',
      revokedAt: null,
    };
    const prisma = {
      degreeCourse: { findFirst: jest.fn().mockResolvedValue(null) },
      certificate: {
        findUnique: jest
          .fn()
          .mockResolvedValueOnce(null) // 签发前查: 还没有证书
          .mockResolvedValueOnce(raced), // 撞唯一约束后回查: 另一条请求已签发
        findFirst: jest.fn().mockResolvedValue(null), // 取流水号
        create: jest.fn().mockRejectedValue({ code: 'P2002' }),
      },
    };
    const service = new CertificatesService(prisma as never, auditLog as never);

    const result = await service.issueCertificate({
      userId: 'user-1',
      type: 'degree',
      refId: 'degree-1',
      title: 'Degree certificate',
    });

    expect(result).toBe(raced);
    expect(prisma.certificate.create).toHaveBeenCalledTimes(1);
  });

  // 流水号撞号(serialNumber 唯一)时换号重试, 不影响同一 (user,type,refId) 幂等。
  it('retries with a new serial number when only the serial collides', async () => {
    const created = { id: 'cert-1', serialNumber: 'OCSG-2026-DEGREE-0003', revokedAt: null };
    const prisma = {
      degreeCourse: { findFirst: jest.fn().mockResolvedValue(null) },
      certificate: {
        findUnique: jest.fn().mockResolvedValue(null),
        findFirst: jest.fn().mockResolvedValue(null), // 取流水号
        create: jest
          .fn()
          .mockRejectedValueOnce({ code: 'P2002' })
          .mockResolvedValueOnce(created),
      },
    };
    const service = new CertificatesService(prisma as never, auditLog as never);

    const result = await service.issueCertificate({
      userId: 'user-1',
      type: 'degree',
      refId: 'degree-1',
      title: 'Degree certificate',
    });

    expect(result).toBe(created);
    expect(prisma.certificate.create).toHaveBeenCalledTimes(2);
  });

  it('never issues a formal certificate for a private personal course', async () => {
    const prisma = {
      course: {
        findUnique: jest.fn().mockResolvedValue({
          origin: 'ai_personal',
          visibility: 'private',
        }),
      },
      certificate: {
        findUnique: jest.fn(),
        create: jest.fn(),
      },
    };
    const service = new CertificatesService(
      prisma as never,
      { log: jest.fn() } as never,
    );

    await expect(
      service.issueCertificate({
        userId: 'owner-1',
        type: 'course',
        refId: 'personal-course-1',
        title: 'Private course certificate',
      }),
    ).rejects.toThrow(BadRequestException);
    expect(prisma.certificate.create).not.toHaveBeenCalled();
  });

  // ==================================================================
  // P2-02: 公开证书详情端点不得下发 userId / metadata
  // ==================================================================
  describe('findCertificateById — P2-02 公开响应不泄露 userId / metadata', () => {
    const certRow = () => ({
      id: 'cert-1',
      userId: 'u1',
      type: 'hackathon',
      refId: 'h1',
      title: '黑客松获奖证书',
      description: '恭喜您在黑客松获奖',
      serialNumber: 'OCSG-2026-HACKATHON-0001',
      issuedAt: new Date('2026-01-01'),
      completedAt: new Date('2026-01-01'),
      imageUrl: null,
      verifyUrl: '/verify/OCSG-2026-HACKATHON-0001',
      revokedAt: null,
      createdAt: new Date('2026-01-01'),
      updatedAt: new Date('2026-01-01'),
      metadata: { score: 95, status: 'winner', hackathonId: 'h1' },
    });

    const build = () => {
      const prisma = {
        certificate: {
          findUnique: jest.fn().mockResolvedValue(certRow()),
        },
        user: {
          findUnique: jest.fn().mockResolvedValue({ id: 'u1', name: '张三' }),
        },
      };
      return { prisma, service: new CertificatesService(prisma as never, auditLog as never) };
    };

    it('匿名访问: 既不返回 userId 也不返回 metadata', async () => {
      const { service } = build();

      const result = await service.findCertificateById('cert-1');

      expect(result).not.toHaveProperty('userId');
      expect(result).not.toHaveProperty('metadata');
      // 公开展示字段仍在
      expect(result.holderName).toBe('张三');
      expect(result.valid).toBe(true);
      expect(result.serialNumber).toBe('OCSG-2026-HACKATHON-0001');
      expect(result.title).toBe('黑客松获奖证书');
    });

    it('查询使用显式 select 白名单, 而不是整行取', async () => {
      const { prisma, service } = build();

      await service.findCertificateById('cert-1');

      const args = prisma.certificate.findUnique.mock.calls[0][0];
      expect(args.select).toBeDefined();
      // userId / metadata 只在 service 内部使用, 不进响应
      expect(args.select.userId).toBe(true);
      expect(args.select.metadata).toBe(true);
      expect(args.select.serialNumber).toBe(true);
      expect(args.select.email).toBeUndefined();
    });

    it('证书持有人本人可见 metadata, 但仍不下发 userId', async () => {
      const { service } = build();

      const result = await service.findCertificateById('cert-1', {
        userId: 'u1',
        role: 'student',
      });

      expect(result.metadata).toEqual({ score: 95, status: 'winner', hackathonId: 'h1' });
      expect(result).not.toHaveProperty('userId');
    });

    it('管理员可见 metadata, 但仍不下发 userId', async () => {
      const { service } = build();

      const result = await service.findCertificateById('cert-1', {
        userId: 'admin-1',
        role: 'admin',
      });

      expect(result.metadata).toBeDefined();
      expect(result).not.toHaveProperty('userId');
    });

    it('他人登录同样看不到 metadata', async () => {
      const { service } = build();

      const result = await service.findCertificateById('cert-1', {
        userId: 'u2',
        role: 'student',
      });

      expect(result).not.toHaveProperty('metadata');
      expect(result).not.toHaveProperty('userId');
    });
  });
});
