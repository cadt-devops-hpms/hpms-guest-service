import { Tier, type Guest } from '@prisma/client';
import { maskPassport, toGuestResponse } from '../../src/guests/guest.mapper';

describe('maskPassport', () => {
  it('keeps only the last 4 characters', () => {
    expect(maskPassport('X12345678')).toBe('****5678');
  });
  it('handles short values', () => {
    expect(maskPassport('AB')).toBe('****AB');
  });
  it('returns null for missing values', () => {
    expect(maskPassport(null)).toBeNull();
    expect(maskPassport(undefined)).toBeNull();
    expect(maskPassport('')).toBeNull();
  });
});

describe('toGuestResponse', () => {
  it('never exposes the raw passport number', () => {
    const guest: Guest = {
      id: '0b6f1c2e-1111-4a5b-9c3d-000000000001',
      fullName: 'Ada Lovelace',
      email: 'ada@example.com',
      phone: null,
      passportOrIdNumber: 'P99887766',
      tier: Tier.BRONZE,
      loyaltyPointsBalance: 0,
      lifetimePoints: 0,
      createdAt: new Date(),
      updatedAt: new Date(),
    };
    const res = toGuestResponse(guest);
    expect(res.passportMasked).toBe('****7766');
    expect(res).not.toHaveProperty('passportOrIdNumber');
    expect(JSON.stringify(res)).not.toContain('P99887766');
  });
});
