import { INestApplication, ValidationPipe } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import { MongoMemoryServer } from "mongodb-memory-server";
import request from "supertest";
import { AppModule } from "../src/app.module";
import { SessionsService } from "../src/sessions/sessions.service";

describe("Voice Agent Lab integration", () => {
  let app: INestApplication;
  let mongo: MongoMemoryServer;
  let sessions: SessionsService;

  beforeAll(async () => {
    mongo = await MongoMemoryServer.create();
    process.env.MONGO_URI = mongo.getUri();

    const moduleRef = await Test.createTestingModule({
      imports: [AppModule]
    }).compile();

    app = moduleRef.createNestApplication();
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }));
    await app.init();
    sessions = app.get(SessionsService);
  }, 120000);

  afterAll(async () => {
    await app.close();
    await mongo.stop();
  });

  it("persists agent config, session history, pipeline events, metrics, and errors summary", async () => {
    const agentResponse = await request(app.getHttpServer())
      .post("/api/agents")
      .send({
        name: "Integration Agent",
        prompt: "Answer in a crisp operator voice.",
        voiceSettings: { lang: "en-US", rate: 1, pitch: 1 },
        modelSettings: { model: "stub-realtime-llm", maxTokens: 64, temperature: 0.2 }
      })
      .expect(201);

    expect(agentResponse.body._id).toBeDefined();

    await request(app.getHttpServer())
      .patch(`/api/agents/${agentResponse.body._id}`)
      .send({
        name: "Updated Integration Agent",
        voiceSettings: { lang: "en-GB", rate: 1.4, pitch: 0.8 },
        modelSettings: { model: "stub-realtime-llm", maxTokens: 128, temperature: 0.5 }
      })
      .expect(200)
      .expect(({ body }) => {
        expect(body.name).toBe("Updated Integration Agent");
        expect(body.voiceSettings.rate).toBe(1.4);
        expect(body.voiceSettings.pitch).toBe(0.8);
        expect(body.modelSettings.maxTokens).toBe(128);
      });

    const sessionId = "integration-session-1";
    await sessions.createSession(sessionId, agentResponse.body._id);
    await sessions.appendTranscript(sessionId, "Can you book a follow-up?");
    await sessions.addMessage(sessionId, "user", "Can you book a follow-up?");
    await sessions.addEvent(sessionId, "stt_started", { source: "browser" }, "started");
    await sessions.addEvent(sessionId, "stt_completed", { source: "browser" });
    await sessions.addEvent(sessionId, "first_token_latency", { latencyMs: 51 });
    await sessions.addMetric(sessionId, "first_token_latency_ms", 51);
    await sessions.addMessage(sessionId, "assistant", "Yes. What time works?");

    await request(app.getHttpServer())
      .get(`/api/sessions/${sessionId}`)
      .expect(200)
      .expect(({ body }) => {
        expect(body.session.sessionId).toBe(sessionId);
        expect(body.messages).toHaveLength(2);
        expect(body.events.map((event: { type: string }) => event.type)).toEqual([
          "stt_started",
          "stt_completed",
          "first_token_latency"
        ]);
        expect(body.metrics[0].name).toBe("first_token_latency_ms");
      });

    await request(app.getHttpServer())
      .get("/api/metrics/summary")
      .expect(200)
      .expect(({ body }) => {
        expect(body.sessions).toBe(1);
        expect(body.errors).toBe(0);
        expect(body.latency[0].avg).toBe(51);
      });
  });
});
