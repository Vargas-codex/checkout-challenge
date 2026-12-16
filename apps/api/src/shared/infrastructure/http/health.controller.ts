import { Controller, Get, Inject } from '@nestjs/common';
import { CLOCK } from '../../application/ports/clock.port.js';
import type { Clock } from '../../application/ports/clock.port.js';

@Controller('health')
export class HealthController {
  constructor(@Inject(CLOCK) private readonly clock: Clock) {}

  @Get()
  check(): { status: 'ok'; timestamp: string } {
    return { status: 'ok', timestamp: this.clock.now().toISOString() };
  }
}
