import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsEmail, IsOptional, IsString, Length, Matches, MaxLength } from 'class-validator';

export const PHONE_PATTERN = /^\+?[0-9 ]{7,20}$/;

export const normalizeEmail = ({ value }: { value: unknown }): unknown =>
  typeof value === 'string' ? value.trim().toLowerCase() : value;
const trim = ({ value }: { value: unknown }): unknown =>
  typeof value === 'string' ? value.trim() : value;

export class CreateGuestDto {
  @ApiProperty({ minLength: 2, maxLength: 100, example: 'Ada Lovelace' })
  @Transform(trim)
  @IsString()
  @Length(2, 100)
  fullName!: string;

  @ApiProperty({ format: 'email', example: 'ada@example.com' })
  @Transform(normalizeEmail)
  @IsEmail()
  email!: string;

  @ApiPropertyOptional({ pattern: PHONE_PATTERN.source, example: '+40 712 345 678' })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @Matches(PHONE_PATTERN, { message: 'phone must be 7-20 digits/spaces, optionally starting with +' })
  phone?: string;

  @ApiPropertyOptional({ maxLength: 30, example: 'X1234567' })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(30)
  passportOrIdNumber?: string;
}
