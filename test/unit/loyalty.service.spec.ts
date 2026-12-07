import { NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import type { PrismaService } from '../../src/common/prisma/prisma.service';
import { LoyaltyService, NOT_ENOUGH_POINTS } from '../../src/loyalty/loyalty.service';
import { fakeLogger, prismaError } from './helpers';

function makePrisma() {
  const tx = {
    guest: {
      updateMany: jest.fn(),
      count: jest.fn(),
      findUniqueOrThrow: jest.fn(),
      update: jest.fn(),
    },
    loyaltyTransaction: { create: jest.fn() },
    processedEvent: { create: jest.fn() },
  };
  const prisma = {
    $transaction: jest.fn((fn: (t: typeof tx) => Promise<unknown>) => fn(tx)),
  };
  return { tx, prisma };
}

const GUEST = '0b6f1c2e-1111-4a5b-9c3d-000000000001';

describe('LoyaltyService.redeem', () => {
  it('returns 404 when no row was updated and the guest does not exist', async () => {
    const { tx, prisma } = makePrisma();
    tx.guest.updateMany.mockResolvedValue({ count: 0 });
    tx.guest.count.mockResolvedValue(0);
    const service = new LoyaltyService(prisma as unknown as PrismaService, fakeLogger());

    await expect(service.redeem(GUEST, { points: 10 })).rejects.toBeInstanceOf(NotFoundException);
    expect(tx.loyaltyTransaction.create).not.toHaveBeenCalled();
  });

  it('returns 422 when the guest exists but the balance is too low', async () => {
    const { tx, prisma } = makePrisma();
    tx.guest.updateMany.mockResolvedValue({ count: 0 });
    tx.guest.count.mockResolvedValue(1);
    const service = new LoyaltyService(prisma as unknown as PrismaService, fakeLogger());

    const err = await service.redeem(GUEST, { points: 10 }).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(UnprocessableEntityException);
    expect((err as Error).message).toBe(NOT_ENOUGH_POINTS);
    expect(tx.loyaltyTransaction.create).not.toHaveBeenCalled();
  });

  it('decrements conditionally and writes a negative ledger row on success', async () => {
    const { tx, prisma } = makePrisma();
    tx.guest.updateMany.mockResolvedValue({ count: 1 });
    tx.loyaltyTransaction.create.mockResolvedValue({ id: 'tx-1' });
    tx.guest.findUniqueOrThrow.mockResolvedValue({ loyaltyPointsBalance: 40 });
    const service = new LoyaltyService(prisma as unknown as PrismaService, fakeLogger());

    const res = await service.redeem(GUEST, { points: 60 });
    expect(res).toEqual({ guestId: GUEST, redeemed: 60, loyaltyPointsBalance: 40, transactionId: 'tx-1' });
    expect(tx.guest.updateMany).toHaveBeenCalledWith({
      where: { id: GUEST, loyaltyPointsBalance: { gte: 60 } },
      data: { loyaltyPointsBalance: { decrement: 60 } },
    });
    expect(tx.loyaltyTransaction.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ pointsDelta: -60, reason: 'REDEEMED' }),
    });
  });
});

describe('LoyaltyService.creditStay', () => {
  it("returns 'duplicate' when the eventId was already processed", async () => {
    const { tx, prisma } = makePrisma();
    tx.processedEvent.create.mockRejectedValue(prismaError('P2002'));
    const service = new LoyaltyService(prisma as unknown as PrismaService, fakeLogger());

    const res = await service.creditStay({
      eventId: 'e1',
      reservationId: 'r1',
      guestId: GUEST,
      totalAmount: 10,
    });
    expect(res).toBe('duplicate');
  });

  it("returns 'unknown_guest' (acked, not retried) when the guest does not exist", async () => {
    const { tx, prisma } = makePrisma();
    tx.processedEvent.create.mockResolvedValue({});
    tx.loyaltyTransaction.create.mockRejectedValue(prismaError('P2003'));
    const service = new LoyaltyService(prisma as unknown as PrismaService, fakeLogger());

    const res = await service.creditStay({ eventId: 'e1', reservationId: 'r1', guestId: GUEST, totalAmount: 10 });
    expect(res).toBe('unknown_guest');
  });

  it('rethrows other errors so the consumer retries', async () => {
    const { tx, prisma } = makePrisma();
    tx.processedEvent.create.mockRejectedValue(new Error('db down'));
    const service = new LoyaltyService(prisma as unknown as PrismaService, fakeLogger());
    await expect(
      service.creditStay({ eventId: 'e1', reservationId: 'r1', guestId: GUEST, totalAmount: 10 }),
    ).rejects.toThrow('db down');
  });
});
