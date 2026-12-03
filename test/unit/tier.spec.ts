import { Tier } from '@prisma/client';
import { tierFor } from '../../src/loyalty/tier';

describe('tierFor', () => {
  it.each([
    [0, Tier.BRONZE],
    [999, Tier.BRONZE],
    [1000, Tier.SILVER],
    [4999, Tier.SILVER],
    [5000, Tier.GOLD],
    [14999, Tier.GOLD],
    [15000, Tier.PLATINUM],
  ])('lifetime %i -> %s', (lifetime, tier) => {
    expect(tierFor(lifetime)).toBe(tier);
  });
});
