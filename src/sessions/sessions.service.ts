import { Injectable, NotFoundException } from "@nestjs/common";
import { InjectModel } from "@nestjs/mongoose";
import { Model } from "mongoose";
import { PipelineEventType, SessionStatus } from "../common/types";
import {
  ErrorLog,
  ErrorLogDocument,
  Message,
  MessageDocument,
  Metric,
  MetricDocument,
  PipelineEvent,
  PipelineEventDocument,
  Session,
  SessionDocument
} from "./schemas";

@Injectable()
export class SessionsService {
  constructor(
    @InjectModel(Session.name) private readonly sessions: Model<SessionDocument>,
    @InjectModel(Message.name) private readonly messages: Model<MessageDocument>,
    @InjectModel(PipelineEvent.name)
    private readonly events: Model<PipelineEventDocument>,
    @InjectModel(Metric.name) private readonly metrics: Model<MetricDocument>,
    @InjectModel(ErrorLog.name) private readonly errors: Model<ErrorLogDocument>
  ) {}

  async createSession(sessionId: string, agentId: string) {
    return this.sessions.findOneAndUpdate(
      { sessionId },
      {
        $setOnInsert: { sessionId, agentId, startedAt: new Date() },
        $set: { status: "active", lastActivityAt: new Date() }
      },
      { upsert: true, returnDocument: "after" }
    );
  }

  async completeSession(sessionId: string, status: SessionStatus = "completed") {
    return this.sessions.findOneAndUpdate(
      { sessionId },
      { status, endedAt: new Date(), lastActivityAt: new Date() },
      { returnDocument: "after" }
    );
  }

  async appendTranscript(sessionId: string, transcript: string) {
    await this.sessions.updateOne(
      { sessionId },
      {
        $set: { transcript, lastActivityAt: new Date() }
      }
    );
  }

  async addMessage(sessionId: string, role: "user" | "assistant" | "system", content: string) {
    const sequence = await this.messages.countDocuments({ sessionId });
    return this.messages.create({ sessionId, role, content, sequence });
  }

  async addEvent(
    sessionId: string,
    type: PipelineEventType,
    data: Record<string, unknown> = {},
    status = "completed"
  ) {
    return this.events.create({ sessionId, type, data, status, at: new Date() });
  }

  async addMetric(sessionId: string, name: string, value: number, tags = {}) {
    return this.metrics.create({ sessionId, name, value, tags, at: new Date() });
  }

  async addError(sessionId: string, stage: string, error: unknown) {
    const message = error instanceof Error ? error.message : String(error);
    await this.completeSession(sessionId, "errored");
    const log = await this.errors.create({
      sessionId,
      stage,
      message,
      details: error instanceof Error ? { stack: error.stack } : {},
      at: new Date()
    });
    await this.addEvent(sessionId, "error", { stage, message }, "failed");
    return log;
  }

  async getHistory(sessionId: string) {
    const session = await this.sessions.findOne({ sessionId }).lean();
    if (!session) {
      throw new NotFoundException(`Session ${sessionId} not found`);
    }
    const [messages, events, metrics, errors] = await Promise.all([
      this.messages.find({ sessionId }).sort({ sequence: 1 }).lean(),
      this.events.find({ sessionId }).sort({ at: 1 }).lean(),
      this.metrics.find({ sessionId }).sort({ at: 1 }).lean(),
      this.errors.find({ sessionId }).sort({ at: 1 }).lean()
    ]);
    return { session, messages, events, metrics, errors };
  }

  async recentSessions(limit = 25) {
    return this.sessions.find().sort({ lastActivityAt: -1 }).limit(limit).lean();
  }

  async metricsSummary() {
    const [sessions, errors, latency] = await Promise.all([
      this.sessions.countDocuments(),
      this.errors.countDocuments(),
      this.metrics.aggregate([
        {
          $group: {
            _id: "$name",
            avg: { $avg: "$value" },
            max: { $max: "$value" },
            count: { $sum: 1 }
          }
        },
        { $sort: { _id: 1 } }
      ])
    ]);
    return { sessions, errors, latency };
  }
}
