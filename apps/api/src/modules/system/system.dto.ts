import { ApiProperty } from '@nestjs/swagger';

export class SystemInfoDataDto {
  @ApiProperty({ example: 'JerseyTZ API' })
  name: string;

  @ApiProperty({ example: '1' })
  apiVersion: string;

  @ApiProperty({ enum: ['TZS'], example: 'TZS' })
  currency: 'TZS';

  @ApiProperty({ enum: ['Africa/Dar_es_Salaam'], example: 'Africa/Dar_es_Salaam' })
  timezone: 'Africa/Dar_es_Salaam';
}

export class SystemInfoEnvelopeDto {
  @ApiProperty({ type: () => SystemInfoDataDto })
  data: SystemInfoDataDto;
}
