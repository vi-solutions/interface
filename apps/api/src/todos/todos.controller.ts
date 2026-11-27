import { Body, Controller, Delete, Get, Param, ParseUUIDPipe, Patch, Post, Req } from "@nestjs/common";
import type { CreateTodoDto, UpdateTodoDto, TaskTemplateDto } from "@interface/shared";
import { TodosService, type TodoActor } from "./todos.service";

type TodoRequest = { user: TodoActor };

@Controller("todos")
export class TodosController {
  constructor(private readonly todos: TodosService) {}

  @Get()
  async findAll(@Req() req: TodoRequest) {
    const data = await this.todos.findAll(req.user);
    return { data, total: data.length };
  }

  @Get("mine")
  async findMine(@Req() req: TodoRequest) {
    const data = await this.todos.findAll({ sub: req.user.sub, isAdmin: false });
    return { data, total: data.length };
  }

  @Get("assignees")
  async assignees(@Req() req: TodoRequest) {
    const data = await this.todos.findAssignees(req.user);
    return { data, total: data.length };
  }

  @Get("templates")
  async templates(@Req() req: TodoRequest) {
    const data = await this.todos.findTemplates(req.user);
    return { data, total: data.length };
  }

  @Post("templates")
  async createTemplate(@Body() dto: TaskTemplateDto, @Req() req: TodoRequest) {
    return { data: await this.todos.createTemplate(dto, req.user) };
  }

  @Patch("templates/:id")
  async updateTemplate(@Param("id", ParseUUIDPipe) id: string, @Body() dto: TaskTemplateDto, @Req() req: TodoRequest) {
    return { data: await this.todos.updateTemplate(id, dto, req.user) };
  }

  @Delete("templates/:id")
  async removeTemplate(@Param("id", ParseUUIDPipe) id: string, @Req() req: TodoRequest) {
    await this.todos.removeTemplate(id, req.user);
    return { data: null };
  }

  @Get(":id")
  async findOne(@Param("id", ParseUUIDPipe) id: string, @Req() req: TodoRequest) {
    return { data: await this.todos.findById(id, req.user) };
  }

  @Post()
  async create(@Body() dto: CreateTodoDto, @Req() req: TodoRequest) {
    return { data: await this.todos.create(dto, req.user) };
  }

  @Patch(":id")
  async update(@Param("id", ParseUUIDPipe) id: string, @Body() dto: UpdateTodoDto, @Req() req: TodoRequest) {
    return { data: await this.todos.update(id, dto, req.user) };
  }

  @Delete(":id")
  async remove(@Param("id", ParseUUIDPipe) id: string, @Req() req: TodoRequest) {
    await this.todos.remove(id, req.user);
    return { data: null };
  }
}
