import { Body, Controller, Get, Param, ParseUUIDPipe, Put, Req } from "@nestjs/common";
import type { ClientRateSheetDetails } from "@interface/shared";
import { ClientRateSheetsService } from "./client-rate-sheets.service";

type RateSheetRequest = { user: { isAdmin: boolean } };

@Controller("clients/:clientId/rate-sheet")
export class ClientRateSheetsController {
  constructor(private readonly sheets: ClientRateSheetsService) {}

  @Get()
  async find(@Param("clientId", ParseUUIDPipe) clientId: string, @Req() req: RateSheetRequest) {
    return { data: await this.sheets.find(clientId, req.user.isAdmin) };
  }

  @Put()
  async save(@Param("clientId", ParseUUIDPipe) clientId: string, @Body() dto: ClientRateSheetDetails, @Req() req: RateSheetRequest) {
    return { data: await this.sheets.save(clientId, dto, req.user.isAdmin) };
  }
}
