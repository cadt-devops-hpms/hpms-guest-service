import { randomUUID } from 'node:crypto';
import request from 'supertest';
import type { App } from 'supertest/types';
import { createTestApp, resetDb, type TestContext } from './app';

describe('Loyalty (integration)', () => {
  let ctx: TestContext;
  let http: App;

  beforeAll(async () => {
    ctx = await createTestApp();
    http = ctx.app.getHttpServer() as App;
  });
  beforeEach(() => resetDb(ctx.prisma));
  afterAll(() => ctx.app.close());

  async function guestWithPoints(points: number): Promise<string> {
    const guest = await ctx.prisma.guest.create({
      data: {
        fullName: 'Points Holder',
        email: `${randomUUID()}@example.com`,
        loyaltyPointsBalance: points,
        lifetimePoints: points,
      },
    });
    return guest.id;
  }

  const redeem = (id: string, points: number) =>
    request(http).post(`/guests/${id}/loyalty/redeem`).send({ points });

  it('redeeming exactly the balance succeeds; one more point is 422; never negative', async () => {
    const id = await guestWithPoints(100);

    const ok = await redeem(id, 100).expect(200);
    expect(ok.body).toMatchObject({ guestId: id, redeemed: 100, loyaltyPointsBalance: 0 });
    expect(ok.body.transactionId).toEqual(expect.any(String));

    const rejected = await redeem(id, 1).expect(422);
    expect(rejected.body.message).toBe('Not enough loyalty points');

    const guest = await ctx.prisma.guest.findUniqueOrThrow({ where: { id } });
    expect(guest.loyaltyPointsBalance).toBe(0);
  });

  it('one point more than the balance is 422 and leaves the balance unchanged', async () => {
    const id = await guestWithPoints(50);
    await redeem(id, 51).expect(422);
    const guest = await ctx.prisma.guest.findUniqueOrThrow({ where: { id } });
    expect(guest.loyaltyPointsBalance).toBe(50);
    expect(await ctx.prisma.loyaltyTransaction.count({ where: { guestId: id } })).toBe(0);
  });

  it('404 for an unknown guest, 400 for bad input', async () => {
    await redeem(randomUUID(), 10).expect(404);
    const id = await guestWithPoints(10);
    await redeem(id, 0).expect(400);
    await redeem(id, 100_001).expect(400);
    await request(http).post(`/guests/${id}/loyalty/redeem`).send({ points: 1.5 }).expect(400);
    await request(http)
      .post(`/guests/${id}/loyalty/redeem`)
      .send({ points: 1, reservationId: 'nope' })
      .expect(400);
  });

  it('concurrency: two parallel redemptions of 60 from 100 -> exactly one succeeds', async () => {
    const id = await guestWithPoints(100);

    const results = await Promise.all([redeem(id, 60), redeem(id, 60)]);
    const statuses = results.map((r) => r.status).sort();
    expect(statuses).toEqual([200, 422]);

    const guest = await ctx.prisma.guest.findUniqueOrThrow({ where: { id } });
    expect(guest.loyaltyPointsBalance).toBe(40);
    const redeemed = await ctx.prisma.loyaltyTransaction.findMany({
      where: { guestId: id, reason: 'REDEEMED' },
    });
    expect(redeemed).toHaveLength(1);
    expect(redeemed[0].pointsDelta).toBe(-60);
  });

  it('the CHECK constraint rejects a negative balance even outside the service', async () => {
    const id = await guestWithPoints(5);
    await expect(
      ctx.prisma.guest.update({ where: { id }, data: { loyaltyPointsBalance: -1 } }),
    ).rejects.toThrow();
  });

  it('creditStay is idempotent per eventId', async () => {
    const guestId = await guestWithPoints(0);
    const event = { eventId: randomUUID(), reservationId: randomUUID(), guestId, totalAmount: 250.99 };

    await expect(ctx.loyalty.creditStay(event)).resolves.toBe('credited');
    await expect(ctx.loyalty.creditStay(event)).resolves.toBe('duplicate');

    const guest = await ctx.prisma.guest.findUniqueOrThrow({ where: { id: guestId } });
    expect(guest.loyaltyPointsBalance).toBe(250);
    expect(guest.lifetimePoints).toBe(250);
    expect(await ctx.prisma.loyaltyTransaction.count({ where: { guestId } })).toBe(1);
    expect(await ctx.prisma.processedEvent.count()).toBe(1);
  });

  it('creditStay crossing 1,000 lifetime points upgrades to SILVER', async () => {
    const guestId = await guestWithPoints(900);
    await ctx.loyalty.creditStay({
      eventId: randomUUID(),
      reservationId: randomUUID(),
      guestId,
      totalAmount: 150,
    });
    const guest = await ctx.prisma.guest.findUniqueOrThrow({ where: { id: guestId } });
    expect(guest.lifetimePoints).toBe(1050);
    expect(guest.tier).toBe('SILVER');
  });

  it('ledger lists transactions newest first with paging', async () => {
    const guestId = await guestWithPoints(0);
    await ctx.loyalty.creditStay({
      eventId: randomUUID(),
      reservationId: randomUUID(),
      guestId,
      totalAmount: 300,
    });
    await redeem(guestId, 100).expect(200);

    const res = await request(http).get(`/guests/${guestId}/loyalty?limit=1`).expect(200);
    expect(res.body).toMatchObject({
      guestId,
      tier: 'BRONZE',
      loyaltyPointsBalance: 200,
      lifetimePoints: 300,
      page: 1,
      limit: 1,
      total: 2,
    });
    expect(res.body.transactions).toHaveLength(1);
    expect(res.body.transactions[0]).toMatchObject({ pointsDelta: -100, reason: 'REDEEMED' });

    await request(http).get(`/guests/${randomUUID()}/loyalty`).expect(404);
    await request(http).get('/guests/nope/loyalty').expect(400);
  });

  it('POST /events with a check-out credits the stay (how reservation-service delivers it)', async () => {
    const guestId = await guestWithPoints(0);
    const evt = {
      eventId: randomUUID(),
      eventType: 'reservation.checked_out',
      correlationId: randomUUID(),
      occurredAt: new Date().toISOString(),
      producer: 'reservation-service',
      version: 1,
      payload: { reservationId: randomUUID(), roomId: randomUUID(), guestId, totalAmount: 120 },
    };
    const res = await request(http).post('/events').send(evt).expect(200);
    expect(res.body).toMatchObject({ handled: true });
    await request(http).post('/events').send(evt).expect(200); // a retried delivery
    const guest = await ctx.prisma.guest.findUniqueOrThrow({ where: { id: guestId } });
    expect(guest.loyaltyPointsBalance).toBe(120);
  });
});
