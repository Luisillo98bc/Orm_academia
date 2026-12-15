import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  ParseUUIDPipe,
  Post,
  UseGuards,
} from '@nestjs/common';
import {
  IsIn,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
} from 'class-validator';
import { Roles } from '../auth/infrastructure/guards/roles.decorator';
import { RolesGuard } from '../auth/infrastructure/guards/roles.guard';
import { JwtAuthGuard } from '../auth/infrastructure/guards/jwt-auth.guard';
import { FacebookCampaignsService } from './facebook-campaigns.service';

class PublishFacebookCampaignDto {
  @IsString()
  @MinLength(1)
  @MaxLength(4000)
  message!: string;
}

class ResolveFacebookCampaignDto {
  @IsIn(['published', 'not_published'])
  outcome!: 'published' | 'not_published';

  @IsOptional()
  @IsString()
  @MaxLength(100)
  postId?: string;
}

@Controller('prospects/facebook-campaigns')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('ADMIN')
export class FacebookCampaignsController {
  constructor(private readonly campaigns: FacebookCampaignsService) {}

  @Get(':cohortId')
  preview(@Param('cohortId', ParseUUIDPipe) cohortId: string) {
    return this.campaigns.preview(cohortId);
  }

  @Post(':cohortId')
  publish(
    @Param('cohortId', ParseUUIDPipe) cohortId: string,
    @Body() body: PublishFacebookCampaignDto,
  ) {
    return this.campaigns.publish(cohortId, body.message);
  }

  @Patch(':cohortId/pending')
  resolvePending(
    @Param('cohortId', ParseUUIDPipe) cohortId: string,
    @Body() body: ResolveFacebookCampaignDto,
  ) {
    return this.campaigns.resolvePending(cohortId, body.outcome, body.postId);
  }
}
