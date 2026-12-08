import { Module } from '@nestjs/common';
import { LoggerModule } from 'nestjs-pino';
import { HealthModule } from './common/health/health.module';
import { loggerConfig } from './common/logging/logger.config';
import { MetricsModule } from './common/metrics/metrics';
import { PrismaModule } from './common/prisma/prisma.module';
import { GuestsModule } from './guests/guests.module';
import { LoyaltyModule } from './loyalty/loyalty.module';

@Module({
  imports: [
    LoggerModule.forRoot(loggerConfig()),
    PrismaModule,
    HealthModule,
    MetricsModule,
    GuestsModule,
    LoyaltyModule,
  ],
})
export class AppModule {}
