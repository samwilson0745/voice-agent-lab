import { ValidationPipe } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { NestExpressApplication } from "@nestjs/platform-express";
import { join } from "path";
import "reflect-metadata";
import { AppModule } from "./app.module";

import dotenv from 'dotenv'
dotenv.config()

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule);
  app.enableCors();
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      transform: true
    })
  );
  app.useStaticAssets(join(process.cwd(), "public"));

  const port = Number(process.env.PORT ?? 3000);
  await app.listen(port);
  console.log(`Voice Agent Lab listening on http://localhost:${port}`);
}

void bootstrap();
