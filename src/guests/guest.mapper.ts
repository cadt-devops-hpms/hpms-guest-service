import type { Guest } from '@prisma/client';
import type { GuestResponse } from './dto/guest-response.dto';

export function maskPassport(value: string | null | undefined): string | null {
  if (!value) return null;
  return `****${value.slice(-4)}`;
}

export function toGuestResponse(guest: Guest): GuestResponse {
  return {
    id: guest.id,
    fullName: guest.fullName,
    email: guest.email,
    phone: guest.phone,
    passportMasked: maskPassport(guest.passportOrIdNumber),
    tier: guest.tier,
    loyaltyPointsBalance: guest.loyaltyPointsBalance,
    lifetimePoints: guest.lifetimePoints,
    createdAt: guest.createdAt,
    updatedAt: guest.updatedAt,
  };
}
