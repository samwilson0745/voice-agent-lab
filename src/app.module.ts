import { Module } from "@nestjs/common";
import { MongooseModule } from "@nestjs/mongoose";
import { AgentsModule } from "./agents/agents.module";
import { MetricsModule } from "./metrics/metrics.module";
import { SessionsModule } from "./sessions/sessions.module";



console.log(process.env.MONGO_URI)
@Module({
  imports: [
    MongooseModule.forRootAsync({
      useFactory: () => ({
        uri: process.env.MONGO_URI ?? "mongodb://127.0.0.1:27017/voice-agent-lab"
      })
    }),
    AgentsModule,
    SessionsModule,
    MetricsModule
  ]
})
export class AppModule {}
