import { Module } from "@nestjs/common";
import { ClientsController } from "./clients.controller";
import { ClientRateSheetsController } from "./client-rate-sheets.controller";
import { ClientRateSheetsService } from "./client-rate-sheets.service";
import { ClientsService } from "./clients.service";

@Module({
  controllers: [ClientsController, ClientRateSheetsController],
  providers: [ClientsService, ClientRateSheetsService],
  exports: [ClientsService],
})
export class ClientsModule {}
