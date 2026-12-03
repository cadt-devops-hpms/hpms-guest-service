import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiTags,
} from '@nestjs/swagger';
import { CreateGuestDto } from './dto/create-guest.dto';
import { GuestListResponse, GuestResponse } from './dto/guest-response.dto';
import { ListGuestsQuery } from './dto/list-guests.query';
import { UpdateGuestDto } from './dto/update-guest.dto';
import { GuestsService } from './guests.service';

const uuid = new ParseUUIDPipe();

@ApiTags('guests')
@ApiBadRequestResponse({ description: 'Validation failed' })
@Controller('guests')
export class GuestsController {
  constructor(private readonly guests: GuestsService) {}

  @Post()
  @ApiCreatedResponse({ type: GuestResponse })
  @ApiConflictResponse({ description: 'Email already registered' })
  create(@Body() dto: CreateGuestDto): Promise<GuestResponse> {
    return this.guests.create(dto);
  }

  @Get()
  @ApiOkResponse({ type: GuestListResponse })
  list(@Query() query: ListGuestsQuery): Promise<GuestListResponse> {
    return this.guests.list(query);
  }

  @Get(':id')
  @ApiOkResponse({ type: GuestResponse })
  @ApiNotFoundResponse({ description: 'Guest not found' })
  findOne(@Param('id', uuid) id: string): Promise<GuestResponse> {
    return this.guests.findOne(id);
  }

  @Patch(':id')
  @ApiOkResponse({ type: GuestResponse })
  @ApiNotFoundResponse({ description: 'Guest not found' })
  @ApiConflictResponse({ description: 'Email already registered' })
  update(@Param('id', uuid) id: string, @Body() dto: UpdateGuestDto): Promise<GuestResponse> {
    return this.guests.update(id, dto);
  }
}
