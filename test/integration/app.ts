import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { Logger } from 'nestjs-pino';
import { AppModule } from '../../src/app.module';
import { configureApp } from '../../src/common/app-setup';
import { PrismaService } from '../../src/common/prisma/prisma.service';
import { CheckoutConsumer } from '../../src/loyalty/checkout.consumer';
import { LoyaltyService } from '../../src/loyalty/loyalty.service';

export interface TestContext {
  app: INestApplication;
  prisma: PrismaService;
  loyalty: LoyaltyService;
  consumer: CheckoutConsumer;
}

export async function createTestApp(): Promise<TestContext> {
  delete process.env.RABBITMQ_URL; // never talk to a real broker from tests
  const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
  const app = moduleRef.createNestApplication({ bufferLogs: true });
  app.useLogger(app.get(Logger));
  configureApp(app);
  await app.init();
  const prisma = app.get(PrismaService);
  await assertTestDatabase(prisma);
  return { app, prisma, loyalty: app.get(LoyaltyService), consumer: app.get(CheckoutConsumer) };
}

export async function resetDb(prisma: PrismaService): Promise<void> {
  await prisma.$executeRawUnsafe(
    'TRUNCATE TABLE "LoyaltyTransaction", "ProcessedEvent", "Guest" RESTART IDENTITY CASCADE',
  );
}

/** Refuses to truncate anything but the configured test database. */
export async function assertTestDatabase(prisma: PrismaService): Promise<void> {
  const [{ db }] = await prisma.$queryRawUnsafe<{ db: string }[]>('SELECT current_database() AS db');
  const expected = process.env.TEST_DATABASE_URL
    ? new URL(process.env.TEST_DATABASE_URL).pathname.slice(1)
    : undefined;
  if (expected && db !== expected) {
    throw new Error(`Integration tests connected to "${db}", expected "${expected}"`);
  }
}
