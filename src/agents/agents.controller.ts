import { Body, Controller, Delete, Get, Param, Patch, Post } from "@nestjs/common";
import { AgentsService } from "./agents.service";
import { CreateAgentDto, UpdateAgentDto } from "./dto";

@Controller("api/agents")
export class AgentsController {
  constructor(private readonly agents: AgentsService) {}

  @Post()
  create(@Body() dto: CreateAgentDto) {
    return this.agents.create(dto);
  }

  @Get()
  findAll() {
    return this.agents.findAll();
  }

  @Get(":id")
  findOne(@Param("id") id: string) {
    return this.agents.findOne(id);
  }

  @Patch(":id")
  update(@Param("id") id: string, @Body() dto: UpdateAgentDto) {
    return this.agents.update(id, dto);
  }

  @Delete(":id")
  remove(@Param("id") id: string) {
    return this.agents.remove(id);
  }
}
