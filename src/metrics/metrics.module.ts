import { Module } from "@nestjs/common";
import { SessionsModule } from "../sessions/sessions.module";
import { MetricsController } from "./metrics.controller";

@Module({
  imports: [SessionsModule],
  controllers: [MetricsController]
})
export class MetricsModule {}
