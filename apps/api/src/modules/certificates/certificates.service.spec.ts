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
});
