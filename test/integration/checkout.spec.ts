import { randomUUID } from 'node:crypto';
import request from 'supertest';
import type { App } from 'supertest/types';
import type { DomainEvent, ReservationCheckedOut } from '../../src/common/events/contracts';
import { createTestApp, resetDb, type TestContext } from './app';

describe('reservation.checked_out consumer (integration)', () => {
  let ctx: TestContext;
  let http: App;

  beforeAll(async () => {
    ctx = await createTestApp();
    http = ctx.app.getHttpServer() as App;
  });
  beforeEach(() => resetDb(ctx.prisma));
  afterAll(() => ctx.app.close());

  async function guest(lifetimePoints = 0): Promise<string> {
    const g = await ctx.prisma.guest.create({
      data: {
        fullName: 'Sok Dara',
        email: `${randomUUID()}@example.com`,
        loyaltyPointsBalance: lifetimePoints,
        lifetimePoints,
      },
    });
    return g.id;
  }

  function checkedOut(guestId: string, totalAmount: number, reservationId = randomUUID()) {
    const evt: DomainEvent<ReservationCheckedOut> = {
      eventId: randomUUID(),
      eventType: 'reservation.checked_out',
      correlationId: randomUUID(),
      occurredAt: new Date().toISOString(),
      producer: 'reservation-service',
      version: 1,
      payload: {
        reservationId,
        roomId: randomUUID(),
        roomNumber: '102',
        guestId,
        nightsCount: 1,
        totalAmount,
        checkedOutAt: new Date().toISOString(),
      },
    };
    return evt;
  }

  it('demo: 1 night at 45.00 USD credits 45 points, visible on GET /guests/:id/loyalty', async () => {
    const id = await guest();
    const evt = checkedOut(id, 45);
    await ctx.consumer.onCheckedOut(evt);

    const res = await request(http).get(`/guests/${id}/loyalty`).expect(200);
    expect(res.body).toMatchObject({ loyaltyPointsBalance: 45, lifetimePoints: 45, tier: 'BRONZE', total: 1 });
    expect(res.body.transactions[0]).toMatchObject({
      pointsDelta: 45,
      reason: 'STAY_COMPLETED',
      reservationId: evt.payload.reservationId,
    });
  });

  it('the same eventId delivered twice credits once', async () => {
    const id = await guest();
    const evt = checkedOut(id, 120);
    await ctx.consumer.onCheckedOut(evt);
    await ctx.consumer.onCheckedOut(evt);
    const g = await ctx.prisma.guest.findUniqueOrThrow({ where: { id } });
    expect(g.loyaltyPointsBalance).toBe(120);
  });

  it('concurrent redeliveries credit once', async () => {
    const id = await guest();
    const evt = checkedOut(id, 80);
    await Promise.all(Array.from({ length: 5 }, () => ctx.consumer.onCheckedOut(evt)));
    const g = await ctx.prisma.guest.findUniqueOrThrow({ where: { id } });
    expect(g.loyaltyPointsBalance).toBe(80);
    expect(await ctx.prisma.loyaltyTransaction.count({ where: { guestId: id } })).toBe(1);
  });

  it('a second event for the same reservation (new eventId) is not credited again', async () => {
    const id = await guest();
    const reservationId = randomUUID();
    await ctx.consumer.onCheckedOut(checkedOut(id, 50, reservationId));
    await ctx.consumer.onCheckedOut(checkedOut(id, 50, reservationId));
    const g = await ctx.prisma.guest.findUniqueOrThrow({ where: { id } });
    expect(g.loyaltyPointsBalance).toBe(50);
  });

  it('crossing 1,000 lifetime points upgrades the tier', async () => {
    const id = await guest(999);
    await ctx.consumer.onCheckedOut(checkedOut(id, 1.99));
    const g = await ctx.prisma.guest.findUniqueOrThrow({ where: { id } });
    expect(g).toMatchObject({ lifetimePoints: 1000, tier: 'SILVER' });
  });

  it('an unknown guest is acked (no retry) and leaves nothing behind', async () => {
    await expect(ctx.consumer.onCheckedOut(checkedOut(randomUUID(), 45))).resolves.toBeUndefined();
    expect(await ctx.prisma.processedEvent.count()).toBe(0);
    expect(await ctx.prisma.loyaltyTransaction.count()).toBe(0);
  });

  it('/metrics labels by route template, never the raw UUID', async () => {
    await request(http).get(`/guests/${randomUUID()}`).expect(404);
    const metrics = await request(http).get('/metrics').expect(200);
    expect(metrics.text).toMatch(/http_requests_total\{method="GET",route="\/guests\/:id",status_code="404"\}/);
    expect(metrics.text).not.toMatch(/route="\/guests\/[0-9a-f]{8}-/);
    expect(metrics.text).toContain('process_cpu_seconds_total');
  });
});
