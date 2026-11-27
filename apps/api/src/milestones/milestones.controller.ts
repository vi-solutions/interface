import {
  Controller,
  Get,
  Post,
  Put,
  Delete,
  Param,
  Body,
  Query,
  Req,
  ForbiddenException,
} from "@nestjs/common";
import { MilestonesService } from "./milestones.service";
import type {
  ApiResponse,
  ApiListResponse,
  Milestone,
  UpcomingMilestone,
  CreateMilestoneDto,
  UpdateMilestoneDto,
} from "@interface/shared";

@Controller("milestones")
export class MilestonesController {
  constructor(private readonly milestonesService: MilestonesService) {}

  @Get("upcoming")
  async upcoming(
    @Req() req: { user: { sub: string; isAdmin: boolean } },
  ): Promise<ApiListResponse<UpcomingMilestone>> {
    const data = await this.milestonesService.findUpcoming(req.user.isAdmin ? undefined : req.user.sub);
    return { data, total: data.length };
  }

  @Get()
  async findByProject(
    @Query("projectId") projectId: string,
  ): Promise<ApiListResponse<Milestone>> {
    const data = await this.milestonesService.findByProject(projectId);
    return { data, total: data.length };
  }

  @Get(":id")
  async findOne(@Param("id") id: string): Promise<ApiResponse<Milestone>> {
    return { data: await this.milestonesService.findById(id) };
  }

  @Post()
  async create(
    @Body() dto: CreateMilestoneDto,
  ): Promise<ApiResponse<Milestone>> {
    return { data: await this.milestonesService.create(dto) };
  }

  @Put(":id")
  async update(
    @Param("id") id: string,
    @Body() dto: UpdateMilestoneDto,
    @Req() req: { user: { isAdmin: boolean } },
  ): Promise<ApiResponse<Milestone>> {
    if (dto.completed !== undefined && !req.user.isAdmin) {
      throw new ForbiddenException("Admin access required");
    }
    return { data: await this.milestonesService.update(id, dto) };
  }

  @Delete(":id")
  async remove(@Param("id") id: string): Promise<void> {
    await this.milestonesService.remove(id);
  }
}
