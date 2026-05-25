import { Controller, Get, Param, Query } from "@nestjs/common";
import { SessionsService } from "./sessions.service";

@Controller("api/sessions")
export class SessionsController {
  constructor(private readonly sessions: SessionsService) {}

  @Get()
  recent(@Query("limit") limit?: string) {
    return this.sessions.recentSessions(limit ? Number(limit) : 25);
  }

  @Get(":sessionId")
  history(@Param("sessionId") sessionId: string) {
    return this.sessions.getHistory(sessionId);
  }
}
