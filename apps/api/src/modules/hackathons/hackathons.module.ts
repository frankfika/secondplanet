import { HackathonPageController } from './hackathon-page.controller';
import { Module } from '@nestjs/common';
import { HackathonsController } from './hackathons.controller';
import { HackathonsService } from './hackathons.service';
import { NotificationModule } from '../notification/notification.module';
import { UploadsModule } from '../uploads/uploads.module';
import { PointsModule } from '../points/points.module';
import { CertificatesModule } from '../certificates/certificates.module';

@Module({
  imports: [NotificationModule, UploadsModule, PointsModule, CertificatesModule],
  controllers: [HackathonsController, HackathonPageController],
  providers: [HackathonsService],
  exports: [HackathonsService],
})
export class HackathonsModule {}
