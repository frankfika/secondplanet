import { ROLES_KEY } from '../../common/decorators/roles.decorator';
import { UserRole } from '@prisma/client';
import { AiOperationsController } from './ai-operations.controller';

describe('AiOperationsController', () => {
  it('is admin-only at class scope', () => {
    expect(Reflect.getMetadata(ROLES_KEY, AiOperationsController)).toEqual([UserRole.admin]);
  });

  it('delegates replay with the authenticated admin identity', async () => {
    const operations = { replay: jest.fn().mockResolvedValue({ id: 'job-2' }) } as any;
    const controller = new AiOperationsController(operations, {} as any, {} as any);
    await expect(controller.replay('job-1', { user: { userId: 'admin-1', role: UserRole.admin } })).resolves.toEqual({ id: 'job-2' });
    expect(operations.replay).toHaveBeenCalledWith('job-1', 'admin-1');
  });
});
