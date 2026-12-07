import { Module } from '@nestjs/common';
import { CheckoutConsumer } from './checkout.consumer';
import { LoyaltyController } from './loyalty.controller';
import { LoyaltyService } from './loyalty.service';

@Module({
  controllers: [LoyaltyController],
  providers: [LoyaltyService, CheckoutConsumer],
  exports: [LoyaltyService],
})
export class LoyaltyModule {}
