import { Module } from "@nestjs/common";
import { MongooseModule } from "@nestjs/mongoose";
import { AgentsModule } from "../agents/agents.module";
import { PipelineService } from "./pipeline.service";
import {
  ErrorLog,
  ErrorLogSchema,
  Message,
  MessageSchema,
  Metric,
  MetricSchema,
  PipelineEvent,
  PipelineEventSchema,
  Session,
  SessionSchema
} from "./schemas";
import { SessionsController } from "./sessions.controller";
import { SessionsGateway } from "./sessions.gateway";
import { SessionsService } from "./sessions.service";

@Module({
  imports: [
    AgentsModule,
    MongooseModule.forFeature([
      { name: Session.name, schema: SessionSchema },
      { name: Message.name, schema: MessageSchema },
      { name: PipelineEvent.name, schema: PipelineEventSchema },
      { name: Metric.name, schema: MetricSchema },
      { name: ErrorLog.name, schema: ErrorLogSchema }
    ])
  ],
  controllers: [SessionsController],
  providers: [SessionsService, SessionsGateway, PipelineService],
  exports: [SessionsService]
})
export class SessionsModule {}
