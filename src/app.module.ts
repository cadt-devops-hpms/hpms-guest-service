import { Module } from '@nestjs/common';
import { LoggerModule } from 'nestjs-pino';
import { EventsModule } from './common/events/events.module';
import { HealthModule } from './common/health/health.module';
import { loggerConfig } from './common/logging/logger.config';
import { MetricsModule } from './common/metrics/metrics';
import { PrismaModule } from './common/prisma/prisma.module';
import { GuestsModule } from './guests/guests.module';
import { SERVICE } from './loyalty/checkout.consumer';
import { LoyaltyModule } from './loyalty/loyalty.module';

@Module({
  imports: [
    LoggerModule.forRoot(loggerConfig()),
    PrismaModule,
    HealthModule,
    MetricsModule,
    EventsModule.forRoot(SERVICE), // RabbitMQ: reservation.checked_out -> CheckoutConsumer
    GuestsModule,
    LoyaltyModule,
  ],
})
export class AppModule {}
