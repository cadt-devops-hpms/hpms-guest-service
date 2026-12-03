import { ApiProperty } from '@nestjs/swagger';
import { Tier } from '@prisma/client';

export class GuestResponse {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty() fullName!: string;
  @ApiProperty({ format: 'email' }) email!: string;
  @ApiProperty({ type: String, nullable: true }) phone!: string | null;
  @ApiProperty({ type: String, nullable: true, example: '****4567' }) passportMasked!: string | null;
  @ApiProperty({ enum: Tier, enumName: 'Tier' }) tier!: Tier;
  @ApiProperty() loyaltyPointsBalance!: number;
  @ApiProperty() lifetimePoints!: number;
  @ApiProperty() createdAt!: Date;
  @ApiProperty() updatedAt!: Date;
}

export class GuestListResponse {
  @ApiProperty({ type: [GuestResponse] }) data!: GuestResponse[];
  @ApiProperty() page!: number;
  @ApiProperty() limit!: number;
  @ApiProperty() total!: number;
}
