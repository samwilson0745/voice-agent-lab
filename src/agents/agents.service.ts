import { Injectable, NotFoundException } from "@nestjs/common";
import { InjectModel } from "@nestjs/mongoose";
import { Model } from "mongoose";
import { Agent, AgentDocument } from "./agent.schema";
import { CreateAgentDto, UpdateAgentDto } from "./dto";

@Injectable()
export class AgentsService {
  constructor(@InjectModel(Agent.name) private readonly model: Model<AgentDocument>) {}

  async create(dto: CreateAgentDto) {
    return this.model.create(dto);
  }

  async findAll() {
    return this.model.find().sort({ updatedAt: -1 }).lean();
  }

  async findOne(id: string) {
    const agent = await this.model.findById(id).lean();
    if (!agent) {
      throw new NotFoundException(`Agent ${id} not found`);
    }
    return agent;
  }

  async update(id: string, dto: UpdateAgentDto) {
    const agent = await this.model
      .findByIdAndUpdate(id, dto, { returnDocument: "after", runValidators: true })
      .lean();
    if (!agent) {
      throw new NotFoundException(`Agent ${id} not found`);
    }
    return agent;
  }

  async remove(id: string) {
    const result = await this.model.findByIdAndDelete(id).lean();
    if (!result) {
      throw new NotFoundException(`Agent ${id} not found`);
    }
    return { deleted: true };
  }
}
