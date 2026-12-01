import { Controller, Get, Inject } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiTooManyRequestsResponse,
} from '@nestjs/swagger';
import { PublicEndpoint } from '../../common/decorators/public.decorator.js';
import { ApiErrorResponseDto } from '../../common/dto/error-response.dto.js';
import { appConfig, type AppRuntimeConfig } from '../../config/app.config.js';
import { SystemInfoEnvelopeDto } from './system.dto.js';

@ApiTags('System')
@Controller({ path: 'system', version: '1' })
export class SystemController {
  constructor(
    @Inject(appConfig.KEY)
    private readonly cfg: AppRuntimeConfig,
  ) {}

  @Get('info')
  @PublicEndpoint()
  @ApiOperation({
    summary: 'Read public platform metadata',
    description:
      'Returns safe non-sensitive API metadata (API name, active version, canonical currency, and business timezone). Never exposes environment variables, server paths, or infrastructure versions.',
  })
  @ApiOkResponse({
    description: 'Safe public system metadata.',
    type: SystemInfoEnvelopeDto,
  })
  @ApiBadRequestResponse({ type: ApiErrorResponseDto })
  @ApiTooManyRequestsResponse({ type: ApiErrorResponseDto })
  getSystemInfo(): SystemInfoEnvelopeDto {
    return {
      data: {
        name: this.cfg.name,
        apiVersion: this.cfg.apiVersion,
        currency: this.cfg.currency,
        timezone: this.cfg.timezone,
      },
    };
  }
}
