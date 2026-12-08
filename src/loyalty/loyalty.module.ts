import { Module } from '@nestjs/common';
import { CheckoutConsumer } from './checkout.consumer';
import { EventsController } from './events.controller';
import { LoyaltyController } from './loyalty.controller';
import { LoyaltyService } from './loyalty.service';

@Module({
  controllers: [LoyaltyController, EventsController],
  providers: [LoyaltyService, CheckoutConsumer],
  exports: [LoyaltyService],
})
export class LoyaltyModule {}
