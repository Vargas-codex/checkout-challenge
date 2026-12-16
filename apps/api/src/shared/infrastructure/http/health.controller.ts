import type { HealthResponse } from '@checkout/contracts';
import { Controller, Get, Inject } from '@nestjs/common';
import { CLOCK } from '../../application/ports/clock.port.js';
import type { Clock } from '../../application/ports/clock.port.js';

@Controller('health')
export class HealthController {
  constructor(@Inject(CLOCK) private readonly clock: Clock) {}

  @Get()
  check(): HealthResponse {
    return { status: 'ok', timestamp: this.clock.now().toISOString() };
  }
}
