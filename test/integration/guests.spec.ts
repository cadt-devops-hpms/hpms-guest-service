import request from 'supertest';
import type { App } from 'supertest/types';
import { createTestApp, resetDb, type TestContext } from './app';

describe('Guests API (integration)', () => {
  let ctx: TestContext;
  let http: App;

  beforeAll(async () => {
    ctx = await createTestApp();
    http = ctx.app.getHttpServer() as App;
  });
  beforeEach(() => resetDb(ctx.prisma));
  afterAll(() => ctx.app.close());

  it('register -> get -> patch -> list with search and paging', async () => {
    const created = await request(http)
      .post('/guests')
      .send({
        fullName: 'Ada Lovelace',
        email: '  Ada@Example.COM ',
        phone: '+40 712 345 678',
        passportOrIdNumber: 'X12345678',
      })
      .expect(201);
    expect(created.body).toMatchObject({
      fullName: 'Ada Lovelace',
      email: 'ada@example.com',
      passportMasked: '****5678',
      tier: 'BRONZE',
      loyaltyPointsBalance: 0,
      lifetimePoints: 0,
    });
    expect(created.body).not.toHaveProperty('passportOrIdNumber');
    const id = created.body.id as string;

    await request(http)
      .post('/guests')
      .send({ fullName: 'Someone Else', email: 'ADA@example.com' })
      .expect(409);

    const got = await request(http).get(`/guests/${id}`).expect(200);
    expect(got.body.email).toBe('ada@example.com');

    const patched = await request(http)
      .patch(`/guests/${id}`)
      .send({ fullName: 'Ada King', email: 'ADA.KING@example.com' })
      .expect(200);
    expect(patched.body).toMatchObject({ fullName: 'Ada King', email: 'ada.king@example.com' });

    await request(http).patch(`/guests/${id}`).send({ tier: 'PLATINUM' }).expect(400);
    await request(http).patch(`/guests/${id}`).send({ loyaltyPointsBalance: 9999 }).expect(400);

    for (let i = 1; i <= 4; i++) {
      await request(http)
        .post('/guests')
        .send({ fullName: `Grace Hopper ${i}`, email: `grace${i}@navy.mil` })
        .expect(201);
    }

    const page1 = await request(http).get('/guests?search=GRACE&page=1&limit=3').expect(200);
    expect(page1.body).toMatchObject({ page: 1, limit: 3, total: 4 });
    expect(page1.body.data).toHaveLength(3);
    expect(page1.body.data[0].fullName).toBe('Grace Hopper 4'); // newest first

    const page2 = await request(http).get('/guests?search=grace&page=2&limit=3').expect(200);
    expect(page2.body.data).toHaveLength(1);

    const byEmail = await request(http).get('/guests?search=KING@EXAMPLE').expect(200);
    expect(byEmail.body.total).toBe(1);

    const all = await request(http).get('/guests').expect(200);
    expect(all.body).toMatchObject({ page: 1, limit: 20, total: 5 });

    await request(http).get('/guests?limit=101').expect(400);
    await request(http).get('/guests?page=0').expect(400);
  });

  it('validates ids and payloads', async () => {
    await request(http).get('/guests/not-a-uuid').expect(400);
    await request(http).get('/guests/6f1b7a52-3e0c-4c1d-9a7e-2b4c8d9e0f11').expect(404);
    await request(http).post('/guests').send({ fullName: 'A', email: 'nope' }).expect(400);
    await request(http)
      .post('/guests')
      .send({ fullName: 'Valid Name', email: 'v@example.com', phone: 'abc' })
      .expect(400);
  });

  it('error responses carry the x-request-id as correlationId', async () => {
    const res = await request(http)
      .get('/guests/6f1b7a52-3e0c-4c1d-9a7e-2b4c8d9e0f11')
      .set('x-request-id', 'test-123')
      .expect(404);
    expect(res.headers['x-request-id']).toBe('test-123');
    expect(res.body).toMatchObject({
      statusCode: 404,
      correlationId: 'test-123',
      path: '/guests/6f1b7a52-3e0c-4c1d-9a7e-2b4c8d9e0f11',
    });
    expect(typeof res.body.timestamp).toBe('string');

    const generated = await request(http).get('/guests/bad').expect(400);
    expect(generated.body.correlationId).toEqual(expect.any(String));
    expect(generated.body.correlationId).toBe(generated.headers['x-request-id']);
  });

  it('health reports the database as up', async () => {
    const res = await request(http).get('/health').expect(200);
    expect(res.body.status).toBe('ok');
    expect(res.body.info.database.status).toBe('up');
  });
});
