import { Tier } from '@prisma/client';

export const TIER_THRESHOLDS = { SILVER: 1_000, GOLD: 5_000, PLATINUM: 15_000 } as const;

/** Tier derived from lifetime points. Pure function. */
export function tierFor(lifetime: number): Tier {
  if (lifetime >= TIER_THRESHOLDS.PLATINUM) return Tier.PLATINUM;
  if (lifetime >= TIER_THRESHOLDS.GOLD) return Tier.GOLD;
  if (lifetime >= TIER_THRESHOLDS.SILVER) return Tier.SILVER;
  return Tier.BRONZE;
}
