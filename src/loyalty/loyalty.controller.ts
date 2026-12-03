import {
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
} from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiTags,
  ApiUnprocessableEntityResponse,
} from '@nestjs/swagger';
import { CORRELATION_HEADER } from '../common/correlation/correlation-id.middleware';
import { LoyaltyQuery, LoyaltyResponse } from './dto/loyalty.dto';
import { RedeemPointsDto, RedeemResponse } from './dto/redeem.dto';
import { LoyaltyService } from './loyalty.service';

@ApiTags('loyalty')
@ApiBadRequestResponse({ description: 'Validation failed' })
@ApiNotFoundResponse({ description: 'Guest not found' })
@Controller('guests/:id/loyalty')
export class LoyaltyController {
  constructor(private readonly loyalty: LoyaltyService) {}

  @Get()
  @ApiOkResponse({ type: LoyaltyResponse })
  getLedger(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Query() query: LoyaltyQuery,
  ): Promise<LoyaltyResponse> {
    return this.loyalty.getLedger(id, query);
  }

  @Post('redeem')
  @HttpCode(HttpStatus.OK)
  @ApiOkResponse({ type: RedeemResponse })
  @ApiUnprocessableEntityResponse({ description: 'Not enough loyalty points' })
  redeem(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: RedeemPointsDto,
    @Headers(CORRELATION_HEADER) correlationId?: string,
  ): Promise<RedeemResponse> {
    return this.loyalty.redeem(id, dto, correlationId);
  }
}
