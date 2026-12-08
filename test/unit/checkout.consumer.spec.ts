import type { DomainEvent, ReservationCheckedOut } from '../../src/common/events/contracts';
import { CheckoutConsumer } from '../../src/loyalty/checkout.consumer';
import type { LoyaltyService } from '../../src/loyalty/loyalty.service';
import { fakeLogger } from './helpers';

const GUEST = '30000000-0000-4000-8000-000000000001';
const RES = '50000000-0000-4000-8000-000000000001';
const EVENT = '0b6f1c2e-1111-4a5b-9c3d-000000000001';

function event(payload: Partial<Record<keyof ReservationCheckedOut, unknown>> = {}): DomainEvent<ReservationCheckedOut> {
  return {
    eventId: EVENT,
    eventType: 'reservation.checked_out',
    correlationId: 'corr-1',
    occurredAt: '2026-12-05T09:00:00Z',
    producer: 'reservation-service',
    version: 1,
    payload: {
      reservationId: RES,
      roomId: '20000000-0000-4000-8000-000000000102',
      roomNumber: '102',
      guestId: GUEST,
      nightsCount: 1,
      totalAmount: 45,
      checkedOutAt: '2026-12-05T09:00:00Z',
      ...payload,
    } as ReservationCheckedOut,
  };
}

function setup() {
  const loyalty = { creditStay: jest.fn().mockResolvedValue('credited') };
  const logger = fakeLogger();
  return { loyalty, logger, consumer: new CheckoutConsumer(loyalty as unknown as LoyaltyService, logger) };
}

describe('CheckoutConsumer (guest)', () => {
  it('credits the stay with the event id and correlation id', async () => {
    const { loyalty, consumer } = setup();
    await consumer.onCheckedOut(event());
    expect(loyalty.creditStay).toHaveBeenCalledWith({
      eventId: EVENT,
      reservationId: RES,
      guestId: GUEST,
      totalAmount: 45,
      correlationId: 'corr-1',
    });
  });

  it('accepts totalAmount sent as a decimal string', async () => {
    const { loyalty, consumer } = setup();
    await consumer.onCheckedOut(event({ totalAmount: '90.50' }));
    expect(loyalty.creditStay).toHaveBeenCalledWith(expect.objectContaining({ totalAmount: 90.5 }));
  });

  it.each([{ guestId: 'nope' }, { reservationId: undefined }, { totalAmount: 'abc' }, { totalAmount: -1 }])(
    'acks a malformed event %j without crediting',
    async (bad) => {
      const { loyalty, logger, consumer } = setup();
      await expect(consumer.onCheckedOut(event(bad))).resolves.toBeUndefined();
      expect(loyalty.creditStay).not.toHaveBeenCalled();
      expect(logger.warn).toHaveBeenCalled();
    },
  );

  it.each(['duplicate', 'unknown_guest'])("acks when creditStay says '%s'", async (result) => {
    const { loyalty, consumer } = setup();
    loyalty.creditStay.mockResolvedValue(result);
    await expect(consumer.onCheckedOut(event())).resolves.toBeUndefined();
  });

  it('rethrows DB errors so POST /events answers 500 and the sender retries', async () => {
    const { loyalty, consumer } = setup();
    loyalty.creditStay.mockRejectedValue(new Error('db down'));
    await expect(consumer.onCheckedOut(event())).rejects.toThrow('db down');
  });
});
