import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { InjectPinoLogger, PinoLogger } from 'nestjs-pino';
import { isPrismaError, RECORD_NOT_FOUND, UNIQUE_VIOLATION } from '../common/prisma/prisma-errors';
import { PrismaService } from '../common/prisma/prisma.service';
import { CreateGuestDto } from './dto/create-guest.dto';
import { GuestListResponse, GuestResponse } from './dto/guest-response.dto';
import { ListGuestsQuery } from './dto/list-guests.query';
import { UpdateGuestDto } from './dto/update-guest.dto';
import { toGuestResponse } from './guest.mapper';

const EMAIL_TAKEN = 'Email already registered';

@Injectable()
export class GuestsService {
  constructor(
    private readonly prisma: PrismaService,
    @InjectPinoLogger(GuestsService.name) private readonly logger: PinoLogger,
  ) {}

  async create(dto: CreateGuestDto): Promise<GuestResponse> {
    try {
      const guest = await this.prisma.guest.create({
        data: {
          fullName: dto.fullName,
          email: dto.email,
          phone: dto.phone,
          passportOrIdNumber: dto.passportOrIdNumber,
        },
      });
      this.logger.info({ guestId: guest.id }, 'Guest registered');
      return toGuestResponse(guest);
    } catch (err) {
      if (isPrismaError(err, UNIQUE_VIOLATION)) throw new ConflictException(EMAIL_TAKEN);
      throw err;
    }
  }

  async list(query: ListGuestsQuery): Promise<GuestListResponse> {
    const { page, limit, search } = query;
    const where: Prisma.GuestWhereInput = search
      ? {
          OR: [
            { fullName: { contains: search, mode: 'insensitive' } },
            { email: { contains: search.toLowerCase(), mode: 'insensitive' } },
          ],
        }
      : {};
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.guest.findMany({
        where,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.guest.count({ where }),
    ]);
    return { data: rows.map(toGuestResponse), page, limit, total };
  }

  async findOne(id: string): Promise<GuestResponse> {
    const guest = await this.prisma.guest.findUnique({ where: { id } });
    if (!guest) throw new NotFoundException(`Guest ${id} not found`);
    return toGuestResponse(guest);
  }

  async update(id: string, dto: UpdateGuestDto): Promise<GuestResponse> {
    try {
      // Only profile fields are copied; tier and point balances belong to the ledger.
      const guest = await this.prisma.guest.update({
        where: { id },
        data: {
          fullName: dto.fullName ?? undefined, // null cannot clear a required field
          email: dto.email ?? undefined,
          phone: dto.phone,
          passportOrIdNumber: dto.passportOrIdNumber,
        },
      });
      this.logger.info({ guestId: id, fields: Object.keys(dto) }, 'Guest updated');
      return toGuestResponse(guest);
    } catch (err) {
      if (isPrismaError(err, RECORD_NOT_FOUND)) throw new NotFoundException(`Guest ${id} not found`);
      if (isPrismaError(err, UNIQUE_VIOLATION)) throw new ConflictException(EMAIL_TAKEN);
      throw err;
    }
  }
}
