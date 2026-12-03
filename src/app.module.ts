import { Module } from '@nestjs/common';
import { LoggerModule } from 'nestjs-pino';
import { HealthModule } from './common/health/health.module';
import { loggerConfig } from './common/logging/logger.config';
import { PrismaModule } from './common/prisma/prisma.module';
import { GuestsModule } from './guests/guests.module';
import { LoyaltyModule } from './loyalty/loyalty.module';

// TODO(metrics): register the Prometheus /metrics module here.
// TODO(events): register the RabbitMQ consumer module here (it calls LoyaltyService.creditStay).
@Module({
  imports: [
    LoggerModule.forRoot(loggerConfig()),
    PrismaModule,
    HealthModule,
    GuestsModule,
    LoyaltyModule,
  ],
})
export class AppModule {}
