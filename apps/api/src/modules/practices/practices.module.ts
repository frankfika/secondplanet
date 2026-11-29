import { Module } from '@nestjs/common';
import { PracticesController } from './practices.controller';
import { PracticesService } from './practices.service';
import { PrismaModule } from '../prisma/prisma.module';
import { BadgesModule } from '../badges/badges.module';
import { PointsModule } from '../points/points.module';
import { CourseAccessPolicyModule } from '../../common/course-access/course-access-policy.module';

@Module({
  // PointsModule: 完成实践项目要发积分(与课时完成共用同一个 PointsService)
  imports: [PrismaModule, BadgesModule, PointsModule, CourseAccessPolicyModule],
  controllers: [PracticesController],
  providers: [PracticesService],
  exports: [PracticesService],
})
export class PracticesModule {}
