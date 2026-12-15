import { Module } from '@nestjs/common';
import { PrismaModule } from '../../shared/infrastructure/prisma/prisma.module';
import { ProspectsController } from './prospects.controller';
import { ProspectsService } from './prospects.service';
import { FacebookCampaignsController } from './facebook-campaigns.controller';
import { FacebookCampaignsService } from './facebook-campaigns.service';

@Module({
  imports: [PrismaModule],
  controllers: [ProspectsController, FacebookCampaignsController],
  providers: [ProspectsService, FacebookCampaignsService],
  exports: [ProspectsService],
})
export class ProspectsModule {}
