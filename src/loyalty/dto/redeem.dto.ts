import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsInt, IsOptional, IsUUID, Max, Min } from 'class-validator';

export class RedeemPointsDto {
  @ApiProperty({ minimum: 1, maximum: 100_000, example: 500 })
  @IsInt()
  @Min(1)
  @Max(100_000)
  points!: number;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  reservationId?: string;
}

export class RedeemResponse {
  @ApiProperty({ format: 'uuid' }) guestId!: string;
  @ApiProperty() redeemed!: number;
  @ApiProperty() loyaltyPointsBalance!: number;
  @ApiProperty({ format: 'uuid' }) transactionId!: string;
}
