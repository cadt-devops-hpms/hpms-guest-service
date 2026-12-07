import { RabbitSubscribe } from '@golevelup/nestjs-rabbitmq';
import { Injectable } from '@nestjs/common';
import { InjectPinoLogger, PinoLogger } from 'nestjs-pino';
import { consumerQueueOptions, EVENTS_EXCHANGE } from '../common/events/consumer-options';
import { RoutingKeys, type DomainEvent, type ReservationCheckedOut } from '../common/events/contracts';
import { LoyaltyService } from './loyalty.service';

export const SERVICE = 'guest-service';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const isUuid = (v: unknown): v is string => typeof v === 'string' && UUID.test(v);

/** Guide §4.4: a guest checks out -> 1 point per 1 USD of totalAmount, credited once. */
@Injectable()
export class CheckoutConsumer {
  constructor(
    private readonly loyalty: LoyaltyService,
    @InjectPinoLogger(CheckoutConsumer.name) private readonly logger: PinoLogger,
  ) {}

  @RabbitSubscribe({
    exchange: EVENTS_EXCHANGE,
    routingKey: [RoutingKeys.RESERVATION_CHECKED_OUT],
    queue: `${SERVICE}.q`,
    ...consumerQueueOptions(SERVICE),
  })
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
      // A retry can't fix a malformed message: ack it and leave a trace.
      this.logger.warn(ctx, 'Malformed check-out event ignored');
      return;
    }

    // DB errors throw -> retried 3 times -> guest-service.dlq. Duplicates and unknown guests are acked.
    await this.loyalty.creditStay({
      eventId: evt.eventId,
      reservationId: p.reservationId,
      guestId: p.guestId,
      totalAmount,
      correlationId: evt.correlationId,
    });
  }
}
