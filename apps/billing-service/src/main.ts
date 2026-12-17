import { ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { AppModule } from './app.module';

async function bootstrap(): Promise<void> {
  const app = await NestFactory.create(AppModule);
  app.setGlobalPrefix('api');
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }));
  const swaggerConfig = new DocumentBuilder()
    .setTitle('Website Builder Billing Service')
    .setDescription(
      'Wallets, credit packages, payments, credit transactions, AI usage, and model pricing.',
    )
    .setVersion('1.0.0')
    .build();
  const swaggerDocument = SwaggerModule.createDocument(app, swaggerConfig);
  SwaggerModule.setup('api/docs', app, swaggerDocument);
  const config = app.get(ConfigService);
  await app.listen(config.get<number>('BILLING_SERVICE_PORT', 3004), '0.0.0.0');
  console.log(`billing-service listening on ${await app.getUrl()}`);
}
void bootstrap();
