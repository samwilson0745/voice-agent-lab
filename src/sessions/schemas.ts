import { Prop, Schema, SchemaFactory } from "@nestjs/mongoose";
import { HydratedDocument, Schema as MongooseSchema } from "mongoose";
import { PipelineEventType, SessionStatus } from "../common/types";

export type SessionDocument = HydratedDocument<Session>;
export type MessageDocument = HydratedDocument<Message>;
export type PipelineEventDocument = HydratedDocument<PipelineEvent>;
export type MetricDocument = HydratedDocument<Metric>;
export type ErrorLogDocument = HydratedDocument<ErrorLog>;

@Schema({ timestamps: true })
export class Session {
  @Prop({ required: true, unique: true, index: true })
  sessionId!: string;

  @Prop({ type: MongooseSchema.Types.ObjectId, ref: "Agent", required: true })
  agentId!: string;

  @Prop({ type: String, enum: ["active", "completed", "errored"], default: "active" })
  status!: SessionStatus;

  @Prop({ default: "" })
  transcript!: string;

  @Prop({ default: Date.now })
  startedAt!: Date;

  @Prop()
  endedAt?: Date;

  @Prop({ default: Date.now })
  lastActivityAt!: Date;
}

@Schema({ timestamps: true })
export class Message {
  @Prop({ required: true, index: true })
  sessionId!: string;

  @Prop({ type: String, enum: ["user", "assistant", "system"], required: true })
  role!: "user" | "assistant" | "system";

  @Prop({ required: true })
  content!: string;

  @Prop({ required: true })
  sequence!: number;
}

@Schema({ timestamps: true })
export class PipelineEvent {
  @Prop({ required: true, index: true })
  sessionId!: string;

  @Prop({
    type: String,
    enum: [
      "stt_started",
      "stt_completed",
      "llm_streaming",
      "first_token_latency",
      "llm_completed",
      "tts_generated",
      "error"
    ],
    required: true
  })
  type!: PipelineEventType;

  @Prop({ default: "completed" })
  status!: string;

  @Prop({ type: MongooseSchema.Types.Mixed, default: {} })
  data!: Record<string, unknown>;

  @Prop({ default: Date.now })
  at!: Date;
}

@Schema({ timestamps: true })
export class Metric {
  @Prop({ required: true, index: true })
  sessionId!: string;

  @Prop({ required: true })
  name!: string;

  @Prop({ required: true })
  value!: number;

  @Prop({ type: MongooseSchema.Types.Mixed, default: {} })
  tags!: Record<string, unknown>;

  @Prop({ default: Date.now })
  at!: Date;
}

@Schema({ timestamps: true })
export class ErrorLog {
  @Prop({ required: true, index: true })
  sessionId!: string;

  @Prop({ required: true })
  stage!: string;

  @Prop({ required: true })
  message!: string;

  @Prop({ type: MongooseSchema.Types.Mixed, default: {} })
  details!: Record<string, unknown>;

  @Prop({ default: Date.now })
  at!: Date;
}

export const SessionSchema = SchemaFactory.createForClass(Session);
export const MessageSchema = SchemaFactory.createForClass(Message);
export const PipelineEventSchema = SchemaFactory.createForClass(PipelineEvent);
export const MetricSchema = SchemaFactory.createForClass(Metric);
export const ErrorLogSchema = SchemaFactory.createForClass(ErrorLog);

MessageSchema.index({ sessionId: 1, sequence: 1 });
PipelineEventSchema.index({ sessionId: 1, at: 1 });
MetricSchema.index({ name: 1, at: -1 });
