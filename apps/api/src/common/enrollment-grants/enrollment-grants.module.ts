import { Global, Module } from '@nestjs/common';
import { EnrollmentGrantsService } from './enrollment-grants.service';

/**
 * 报名授权账本是跨模块的访问权基础设施(订单 / 学位 / 报名 / 用户 / 学习项目
 * 都要写授权), 因此做成 global module, 避免每个业务模块重复 import。
 */
@Global()
@Module({
  providers: [EnrollmentGrantsService],
  exports: [EnrollmentGrantsService],
})
export class EnrollmentGrantsModule {}
