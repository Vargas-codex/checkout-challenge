import { Module } from '@nestjs/common';
import { CLOCK } from './shared/application/ports/clock.port.js';
import { HealthController } from './shared/infrastructure/http/health.controller.js';
import { SystemClock } from './shared/infrastructure/system-clock.js';

@Module({
  controllers: [HealthController],
  providers: [{ provide: CLOCK, useClass: SystemClock }],
})
export class AppModule {}
