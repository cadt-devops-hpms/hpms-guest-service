import { ConflictException, NotFoundException } from '@nestjs/common';
import type { PrismaService } from '../../src/common/prisma/prisma.service';
import { GuestsService } from '../../src/guests/guests.service';
import { fakeLogger, prismaError } from './helpers';

describe('GuestsService', () => {
  const prisma = { guest: { create: jest.fn(), update: jest.fn(), findUnique: jest.fn() } };
  const service = new GuestsService(prisma as unknown as PrismaService, fakeLogger());

  beforeEach(() => jest.resetAllMocks());

  it('create maps P2002 to 409 Conflict', async () => {
    prisma.guest.create.mockRejectedValue(prismaError('P2002'));
    await expect(
      service.create({ fullName: 'Ada', email: 'ada@example.com' }),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it('create rethrows unknown errors', async () => {
    prisma.guest.create.mockRejectedValue(new Error('boom'));
    await expect(service.create({ fullName: 'Ada', email: 'a@b.co' })).rejects.toThrow('boom');
  });

  it('update maps P2025 to 404 and P2002 to 409', async () => {
    prisma.guest.update.mockRejectedValueOnce(prismaError('P2025'));
    await expect(service.update('id', { fullName: 'X Y' })).rejects.toBeInstanceOf(NotFoundException);
    prisma.guest.update.mockRejectedValueOnce(prismaError('P2002'));
    await expect(service.update('id', { email: 'x@y.co' })).rejects.toBeInstanceOf(ConflictException);
  });

  it('findOne throws 404 when missing', async () => {
    prisma.guest.findUnique.mockResolvedValue(null);
    await expect(service.findOne('id')).rejects.toBeInstanceOf(NotFoundException);
  });
});
