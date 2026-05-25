import {
  ConnectedSocket,
  MessageBody,
  SubscribeMessage,
  WebSocketGateway,
  WebSocketServer
} from "@nestjs/websockets";
import { randomUUID } from "crypto";
import { Server, Socket } from "socket.io";
import { AgentsService } from "../agents/agents.service";
import { PipelineEventType } from "../common/types";
import { PipelineService } from "./pipeline.service";
import { SessionsService } from "./sessions.service";

interface SessionRuntime {
  sessionId: string;
  agentId: string;
  transcript: string;
  streaming: boolean;
}

@WebSocketGateway({ cors: true })
export class SessionsGateway {
  @WebSocketServer()
  server!: Server;

  private readonly runtimes = new Map<string, SessionRuntime>();

  constructor(
    private readonly agents: AgentsService,
    private readonly sessions: SessionsService,
    private readonly pipeline: PipelineService
  ) {}

  @SubscribeMessage("session:start")
  async startSession(
    @MessageBody() body: { agentId: string; sessionId?: string },
    @ConnectedSocket() socket: Socket
  ) {
    const agent = await this.agents.findOne(body.agentId);
    const sessionId = body.sessionId ?? randomUUID();
    await socket.join(sessionId);
    await this.sessions.createSession(sessionId, String(agent._id));
    this.runtimes.set(sessionId, {
      sessionId,
      agentId: String(agent._id),
      transcript: "",
      streaming: false
    });
    socket.emit("session:started", { sessionId, agent });
    return { sessionId };
  }

  @SubscribeMessage("stt:start")
  async sttStarted(@MessageBody() body: { sessionId: string }) {
    await this.emitEvent(body.sessionId, "stt_started", { source: "browser" }, "started");
  }

  @SubscribeMessage("transcript:final")
  async transcriptFinal(
    @MessageBody() body: { sessionId: string; transcript: string },
    @ConnectedSocket() socket: Socket
  ) {
    const runtime = this.runtimes.get(body.sessionId);
    if (!runtime) {
      socket.emit("pipeline:error", {
        sessionId: body.sessionId,
        message: "Unknown sessionId. Start a session first."
      });
      return;
    }
    if (runtime.streaming) {
      socket.emit("pipeline:error", {
        sessionId: body.sessionId,
        message: "A response is already streaming for this session."
      });
      return;
    }

    runtime.streaming = true;
    runtime.transcript = body.transcript;
    const pipelineStart = Date.now();

    try {
      await this.sessions.appendTranscript(body.sessionId, body.transcript);
      await this.sessions.addMessage(body.sessionId, "user", body.transcript);
      await this.emitEvent(
        body.sessionId,
        "stt_completed",
        { transcript: body.transcript, source: "browser" },
        "completed"
      );

      const agent = await this.agents.findOne(runtime.agentId);
      let assistant = "";
      let tokenIndex = 0;
      let firstTokenSent = false;

      await this.emitEvent(body.sessionId, "llm_streaming", { model: agent.modelSettings?.model }, "started");
      for await (const chunk of this.pipeline.streamResponse(agent, body.transcript)) {
        assistant += chunk;
        tokenIndex += 1;
        if (!firstTokenSent) {
          firstTokenSent = true;
          const latency = Date.now() - pipelineStart;
          await this.sessions.addMetric(body.sessionId, "first_token_latency_ms", latency, {
            agentId: runtime.agentId
          });
          await this.emitEvent(body.sessionId, "first_token_latency", { latencyMs: latency });
        }
        this.server.to(body.sessionId).emit("llm:chunk", {
          sessionId: body.sessionId,
          chunk,
          tokenIndex
        });
      }

      await this.sessions.addMessage(body.sessionId, "assistant", assistant);
      const totalLatency = Date.now() - pipelineStart;
      await this.sessions.addMetric(body.sessionId, "total_pipeline_latency_ms", totalLatency, {
        agentId: runtime.agentId
      });
      await this.emitEvent(body.sessionId, "llm_completed", {
        tokens: tokenIndex,
        latencyMs: totalLatency
      });
      await this.emitEvent(body.sessionId, "tts_generated", {
        mode: "browser_speech_synthesis",
        characters: assistant.length
      });
      this.server.to(body.sessionId).emit("tts:speak", {
        sessionId: body.sessionId,
        text: assistant,
        voiceSettings: agent.voiceSettings
      });
      this.server.to(body.sessionId).emit("metrics:update", await this.sessions.metricsSummary());
    } catch (error) {
      await this.sessions.addError(body.sessionId, "pipeline", error);
      this.server.to(body.sessionId).emit("pipeline:error", {
        sessionId: body.sessionId,
        message: error instanceof Error ? error.message : String(error)
      });
    } finally {
      runtime.streaming = false;
    }
  }

  @SubscribeMessage("session:end")
  async endSession(@MessageBody() body: { sessionId: string }) {
    await this.sessions.completeSession(body.sessionId);
    this.runtimes.delete(body.sessionId);
    this.server.to(body.sessionId).emit("session:ended", { sessionId: body.sessionId });
  }

  private async emitEvent(
    sessionId: string,
    type: PipelineEventType,
    data: Record<string, unknown> = {},
    status = "completed"
  ) {
    const event = await this.sessions.addEvent(sessionId, type, data, status);
    this.server.to(sessionId).emit("pipeline:event", event);
    return event;
  }
}
