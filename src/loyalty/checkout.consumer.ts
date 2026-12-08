import { Injectable } from '@nestjs/common';
import { InjectPinoLogger, PinoLogger } from 'nestjs-pino';
import type { DomainEvent, ReservationCheckedOut } from '../common/events/contracts';
import { LoyaltyService } from './loyalty.service';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const isUuid = (v: unknown): v is string => typeof v === 'string' && UUID.test(v);

/** Guide §4.4: a guest checks out -> 1 point per 1 USD of totalAmount, credited once. */
@Injectable()
export class CheckoutConsumer {
  constructor(
    private readonly loyalty: LoyaltyService,
    @InjectPinoLogger(CheckoutConsumer.name) private readonly logger: PinoLogger,
  ) {}

  async onCheckedOut(evt: DomainEvent<ReservationCheckedOut>): Promise<void> {
    const ctx = { correlationId: evt?.correlationId, eventId: evt?.eventId, eventType: evt?.eventType };
    const p = evt?.payload;
    const totalAmount = Number(p?.totalAmount);
    if (
      !isUuid(evt?.eventId) ||
      !isUuid(p?.guestId) ||
      !isUuid(p?.reservationId) ||
      !Number.isFinite(totalAmount) ||
      totalAmount < 0
    ) {
      // A retry can't fix a malformed event: answer 200 and leave a trace.
      this.logger.warn(ctx, 'Malformed check-out event ignored');
      return;
    }

    // DB errors throw -> POST /events answers 500 -> the sender retries (3 attempts).
    // Duplicates and unknown guests are not errors.
    await this.loyalty.creditStay({
      eventId: evt.eventId,
      reservationId: p.reservationId,
      guestId: p.guestId,
      totalAmount,
      correlationId: evt.correlationId,
    });
  }
}
