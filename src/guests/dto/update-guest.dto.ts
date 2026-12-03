import { PartialType } from '@nestjs/swagger';
import { CreateGuestDto } from './create-guest.dto';

/** Only profile fields. tier / balance / lifetimePoints are rejected by forbidNonWhitelisted. */
export class UpdateGuestDto extends PartialType(CreateGuestDto) {}
