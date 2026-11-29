import {
  Controller,
  Get,
  Header,
  Post,
  Patch,
  Delete,
  Param,
  Query,
  Body,
  ParseUUIDPipe,
  Req,
  ForbiddenException,
} from "@nestjs/common";
import { InvoicesService } from "./invoices.service";
import type { CreateInvoiceDto, UpdateInvoiceDto } from "@interface/shared";

@Controller("invoices")
export class InvoicesController {
  constructor(private readonly invoicesService: InvoicesService) {}

  @Get("preview")
  preview(
    @Query("projectId") projectId: string,
    @Query("periodStart") periodStart: string,
    @Query("periodEnd") periodEnd: string,
  ) {
    return this.invoicesService.preview(projectId, periodStart, periodEnd);
  }

  @Get()
  findAll(@Query("projectId") projectId?: string) {
    return this.invoicesService.findAll(projectId).then((data) => ({ data }));
  }

  @Get(":id")
  @Header("Cache-Control", "no-store")
  findById(@Param("id", ParseUUIDPipe) id: string) {
    return this.invoicesService.openInvoice(id).then((data) => ({ data }));
  }

  @Get(":id/activity")
  activity(
    @Param("id", ParseUUIDPipe) id: string,
    @Query("offset") offset: string | undefined,
    @Req() req: { user: { isAdmin: boolean } },
  ) {
    if (!req.user.isAdmin) throw new ForbiddenException("Admin access required");
    return this.invoicesService.getActivity(id, Number(offset ?? 0)).then((data) => ({ data }));
  }

  @Post()
  create(@Body() dto: CreateInvoiceDto) {
    return this.invoicesService.create(dto).then((data) => ({ data }));
  }

  @Patch(":id")
  update(
    @Param("id", ParseUUIDPipe) id: string,
    @Body() dto: UpdateInvoiceDto,
    @Req() req: { user: { isAdmin: boolean } },
  ) {
    if (!req.user.isAdmin) throw new ForbiddenException("Admin access required");
    return this.invoicesService.update(id, dto).then((data) => ({ data }));
  }

  @Delete(":id")
  remove(@Param("id", ParseUUIDPipe) id: string) {
    return this.invoicesService.remove(id).then(() => ({ data: null }));
  }
}
