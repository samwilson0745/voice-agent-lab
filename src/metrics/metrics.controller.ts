import { Controller, Get } from "@nestjs/common";
import { SessionsService } from "../sessions/sessions.service";

@Controller("api/metrics")
export class MetricsController {
  constructor(private readonly sessions: SessionsService) {}

  @Get("summary")
  summary() {
    return this.sessions.metricsSummary();
  }
}
