import { Injectable, NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import { LoyaltyReason } from '@prisma/client';
import { InjectPinoLogger, PinoLogger } from 'nestjs-pino';
import {
  FOREIGN_KEY_VIOLATION,
  isPrismaError,
  RECORD_NOT_FOUND,
  UNIQUE_VIOLATION,
} from '../common/prisma/prisma-errors';
import { PrismaService } from '../common/prisma/prisma.service';
import { CreditStayInput, CreditStayResult, LoyaltyQuery, LoyaltyResponse } from './dto/loyalty.dto';
import { RedeemPointsDto, RedeemResponse } from './dto/redeem.dto';
import { tierFor } from './tier';

export const NOT_ENOUGH_POINTS = 'Not enough loyalty points';

@Injectable()
export class LoyaltyService {
  constructor(
    private readonly prisma: PrismaService,
    @InjectPinoLogger(LoyaltyService.name) private readonly logger: PinoLogger,
  ) {}

  async getLedger(guestId: string, query: LoyaltyQuery): Promise<LoyaltyResponse> {
    const { page, limit } = query;
    const guest = await this.prisma.guest.findUnique({ where: { id: guestId } });
    if (!guest) throw new NotFoundException(`Guest ${guestId} not found`);

    const [rows, total] = await this.prisma.$transaction([
      this.prisma.loyaltyTransaction.findMany({
        where: { guestId },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip: (page - 1) * limit,
        take: limit,
        select: { id: true, pointsDelta: true, reason: true, reservationId: true, createdAt: true },
      }),
      this.prisma.loyaltyTransaction.count({ where: { guestId } }),
    ]);

    return {
      guestId,
      tier: guest.tier,
      loyaltyPointsBalance: guest.loyaltyPointsBalance,
      lifetimePoints: guest.lifetimePoints,
      transactions: rows,
      page,
      limit,
      total,
    };
  }

  /**
   * Atomic redemption: the balance check and the decrement are one conditional UPDATE,
   * so concurrent redemptions can never overdraw the balance.
   */
  async redeem(guestId: string, dto: RedeemPointsDto, correlationId?: string): Promise<RedeemResponse> {
    const { points, reservationId } = dto;
    const result = await this.prisma.$transaction(async (tx) => {
      const { count } = await tx.guest.updateMany({
        where: { id: guestId, loyaltyPointsBalance: { gte: points } },
        data: { loyaltyPointsBalance: { decrement: points } },
      });
      if (count === 0) {
        const exists = await tx.guest.count({ where: { id: guestId } });
        return { ok: false as const, exists: exists > 0 };
      }
      const transaction = await tx.loyaltyTransaction.create({
        data: { guestId, reservationId, pointsDelta: -points, reason: LoyaltyReason.REDEEMED },
      });
      const guest = await tx.guest.findUniqueOrThrow({
        where: { id: guestId },
        select: { loyaltyPointsBalance: true },
      });
      return { ok: true as const, transactionId: transaction.id, balance: guest.loyaltyPointsBalance };
    });

    if (!result.ok) {
      if (!result.exists) throw new NotFoundException(`Guest ${guestId} not found`);
      this.logger.warn({ guestId, points, correlationId }, 'Redeem rejected');
      throw new UnprocessableEntityException(NOT_ENOUGH_POINTS);
    }

    this.logger.info({ guestId, points, correlationId, transactionId: result.transactionId }, 'Points redeemed');
    return {
      guestId,
      redeemed: points,
      loyaltyPointsBalance: result.balance,
      transactionId: result.transactionId,
    };
  }

  /**
   * Credits a completed stay: floor(totalAmount) points, then recomputes the tier.
   * Called by CheckoutConsumer for reservation.checked_out. Idempotent twice over:
   * per eventId (ProcessedEvent) and per reservation (@@unique([reservationId, reason])).
   */
  async creditStay(input: CreditStayInput): Promise<CreditStayResult> {
    const { eventId, reservationId, guestId, totalAmount, correlationId } = input;
    const points = Math.floor(totalAmount);
    try {
      await this.prisma.$transaction(async (tx) => {
        await tx.processedEvent.create({ data: { eventId } });
        await tx.loyaltyTransaction.create({
          data: { guestId, reservationId, pointsDelta: points, reason: LoyaltyReason.STAY_COMPLETED },
        });
        const guest = await tx.guest.update({
          where: { id: guestId },
          data: {
            loyaltyPointsBalance: { increment: points },
            lifetimePoints: { increment: points },
          },
          select: { lifetimePoints: true, tier: true },
        });
        const tier = tierFor(guest.lifetimePoints);
        if (tier !== guest.tier) {
          await tx.guest.update({ where: { id: guestId }, data: { tier } });
          this.logger.info({ guestId, from: guest.tier, to: tier, correlationId, eventId }, 'Tier changed');
        }
      });
    } catch (err) {
      if (isPrismaError(err, UNIQUE_VIOLATION)) {
        this.logger.info({ eventId, guestId, reservationId, correlationId }, 'Duplicate stay event ignored');
        return 'duplicate';
      }
      if (isPrismaError(err, FOREIGN_KEY_VIOLATION) || isPrismaError(err, RECORD_NOT_FOUND)) {
        this.logger.warn({ eventId, guestId, reservationId, correlationId }, 'Stay for unknown guest ignored');
        return 'unknown_guest';
      }
      throw err; // DB trouble: POST /events answers 500 -> the sender retries
    }
    this.logger.info({ eventId, guestId, reservationId, points, correlationId }, 'Stay credited');
    return 'credited';
  }
}
