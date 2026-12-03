import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { LoyaltyReason, Tier } from '@prisma/client';
import { Type } from 'class-transformer';
import { IsInt, IsOptional, Max, Min } from 'class-validator';

export class LoyaltyQuery {
  @ApiPropertyOptional({ minimum: 1, default: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page: number = 1;

  @ApiPropertyOptional({ minimum: 1, maximum: 100, default: 50 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit: number = 50;
}

export class LoyaltyTransactionResponse {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty() pointsDelta!: number;
  @ApiProperty({ enum: LoyaltyReason, enumName: 'LoyaltyReason' }) reason!: LoyaltyReason;
  @ApiProperty({ type: String, format: 'uuid', nullable: true }) reservationId!: string | null;
  @ApiProperty() createdAt!: Date;
}

export class LoyaltyResponse {
  @ApiProperty({ format: 'uuid' }) guestId!: string;
  @ApiProperty({ enum: Tier, enumName: 'Tier' }) tier!: Tier;
  @ApiProperty() loyaltyPointsBalance!: number;
  @ApiProperty() lifetimePoints!: number;
  @ApiProperty({ type: [LoyaltyTransactionResponse] }) transactions!: LoyaltyTransactionResponse[];
  @ApiProperty() page!: number;
  @ApiProperty() limit!: number;
  @ApiProperty() total!: number;
}

/** Payload of the (future) reservation.completed event. */
export interface CreditStayInput {
  eventId: string;
  reservationId: string;
  guestId: string;
  totalAmount: number;
}

export type CreditStayResult = 'credited' | 'duplicate';
