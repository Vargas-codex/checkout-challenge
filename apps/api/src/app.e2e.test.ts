import { HealthResponseSchema } from '@checkout/contracts';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from './app.module.js';
import { createApp } from './create-app.js';
import { CLOCK } from './shared/application/ports/clock.port.js';
import { SystemClock } from './shared/infrastructure/system-clock.js';

describe('GET /health', () => {
  it('boots the real AppModule and answers 200 with status and an ISO timestamp', async () => {
    const app = await createApp({ logger: false });
    await app.init();

    const res = await request(app.getHttpServer()).get('/health');

    expect(res.status).toBe(200);
    expect(() => HealthResponseSchema.parse(res.body)).not.toThrow();
    expect(res.body.status).toBe('ok');
    expect(new Date(res.body.timestamp).toISOString()).toBe(res.body.timestamp);
    await app.close();
  });

  it('resolves the clock through the CLOCK token', async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(CLOCK)
      .useValue({ now: () => new Date('2026-01-01T00:00:00.000Z') })
      .compile();
    const app = moduleRef.createNestApplication();
    await app.init();

    const res = await request(app.getHttpServer()).get('/health');

    expect(res.body).toEqual({ status: 'ok', timestamp: '2026-01-01T00:00:00.000Z' });
    await app.close();
  });

  it('returns 404 for unknown routes', async () => {
    const app = await createApp({ logger: false });
    await app.init();

    const res = await request(app.getHttpServer()).get('/nope');

    expect(res.status).toBe(404);
    await app.close();
  });
});

describe('createApp defaults', () => {
  it('uses the default logger levels when no options are given', async () => {
    const app = await createApp();
    await app.init();
    expect(app.getHttpServer()).toBeDefined();
    await app.close();
  });
});

describe('SystemClock', () => {
  it('returns a Date', () => {
    expect(new SystemClock().now()).toBeInstanceOf(Date);
  });
});
