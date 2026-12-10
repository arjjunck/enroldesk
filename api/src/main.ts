import { ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { Logger } from 'nestjs-pino';
import { AppModule } from './app.module';

async function bootstrap() {
  // bufferLogs so startup logs are held until the pino logger is installed,
  // then replayed through it (no stray console logger during boot).
  const app = await NestFactory.create(AppModule, { bufferLogs: true });
  app.useLogger(app.get(Logger));

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );

  // Allow the Next.js web app (and anything else listed in CORS_ORIGINS) to
  // call this API from the browser. Defaults to the local web app origin so
  // dev works out of the box; set CORS_ORIGINS (comma-separated) to override.
  const corsOrigins = (process.env.CORS_ORIGINS ?? 'http://localhost:3000')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);
  app.enableCors({ origin: corsOrigins });

  const config = new DocumentBuilder()
    .setTitle('EnrolDesk API')
    .setDescription('Enrolment and compliance API for provider staff')
    .setVersion('0.1.0')
    .build();
  const document = SwaggerModule.createDocument(app, config);
  SwaggerModule.setup('docs', app, document);

  const logger = app.get(Logger);
  const port = process.env.PORT ?? 4000;
  await app.listen(port);
  logger.log(`EnrolDesk API listening on http://localhost:${port}`);
  logger.log(`API docs at http://localhost:${port}/docs`);
}
void bootstrap();
