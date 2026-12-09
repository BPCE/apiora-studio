import { HttpStatus, ServiceUnavailableException } from '@nestjs/common';
import { TerminusModule } from '@nestjs/terminus';
import { Test } from '@nestjs/testing';

import type { TestingModule } from '@nestjs/testing';

import { getDb } from '@infrastructure/database/drizzle.client';

import { DatabaseHealthIndicator } from './database.health-indicator';
import { HealthController } from './health.controller';
import { StorageHealthIndicator } from './storage.health-indicator';

jest.mock('@infrastructure/database/drizzle.client', () => ({
  getDb: jest.fn(),
}));

describe('[UNIT] HealthController', () => {
  let moduleRef: TestingModule;
  let controller: HealthController;

  beforeAll(async () => {
    moduleRef = await Test.createTestingModule({
      imports: [TerminusModule.forRoot({ logger: false })],
      controllers: [HealthController],
      providers: [
        DatabaseHealthIndicator,
        {
          provide: StorageHealthIndicator,
          useValue: {
            isHealthy: jest
              .fn()
              .mockResolvedValue({ storage: { status: 'up' } }),
          },
        },
      ],
    }).compile();
    controller = moduleRef.get(HealthController);
  });

  beforeEach(() => {
    jest.clearAllMocks();
  });

  afterAll(async () => {
    await moduleRef.close();
  });

  it('reports liveness without checking dependencies', async () => {
    await expect(controller.live()).resolves.toEqual({
      status: 'ok',
      info: {},
      error: {},
      details: {},
    });
    expect(getDb).not.toHaveBeenCalled();
  });

  it('reports readiness after PostgreSQL responds', async () => {
    const execute = jest.fn().mockResolvedValue(undefined);
    (getDb as jest.Mock).mockReturnValue({ execute });

    await expect(controller.ready()).resolves.toEqual({
      status: 'ok',
      info: { database: { status: 'up' }, storage: { status: 'up' } },
      error: {},
      details: { database: { status: 'up' }, storage: { status: 'up' } },
    });
    expect(execute).toHaveBeenCalledTimes(1);
  });

  it('returns the backend release version', () => {
    process.env.APP_VERSION = '9.9.9';
    expect(controller.version()).toEqual({
      service: 'backend',
      version: '9.9.9',
    });
    delete process.env.APP_VERSION;
  });

  it('reports service unavailable when PostgreSQL cannot be reached', async () => {
    const execute = jest.fn().mockRejectedValue(new Error('connection failed'));
    (getDb as jest.Mock).mockReturnValue({ execute });

    let healthError: unknown;
    try {
      await controller.ready();
    } catch (error) {
      healthError = error;
    }

    expect(healthError).toBeInstanceOf(ServiceUnavailableException);
    expect((healthError as ServiceUnavailableException).getStatus()).toBe(
      HttpStatus.SERVICE_UNAVAILABLE,
    );
    expect(
      (healthError as ServiceUnavailableException).getResponse(),
    ).toMatchObject({
      status: 'error',
      error: { database: { status: 'down' } },
      details: { database: { status: 'down' } },
    });
    expect(execute).toHaveBeenCalledTimes(1);
  });
});
