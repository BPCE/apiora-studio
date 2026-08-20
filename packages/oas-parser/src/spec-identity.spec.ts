import { describe, expect, it } from 'vitest';

import {
  DEFAULT_OPENAPI_IDENTITY,
  detectSpecIdentity,
  specIdentityFromVersion,
} from './spec-identity';

describe('detectSpecIdentity', () => {
  it('reads openapi 3.x', () => {
    expect(detectSpecIdentity({ openapi: '3.0.3' })).toEqual({
      family: 'openapi',
      version: '3.0.3',
    });
  });

  it('reads swagger 2.0 and does not default to OpenAPI 3', () => {
    expect(detectSpecIdentity({ swagger: '2.0' })).toEqual({
      family: 'swagger',
      version: '2.0',
    });
  });

  it('normalizes numeric swagger: 2 from YAML 1.1', () => {
    expect(detectSpecIdentity({ swagger: 2 })).toEqual({
      family: 'swagger',
      version: '2.0',
    });
  });

  it('prefers swagger when both keys are present', () => {
    expect(
      detectSpecIdentity({ swagger: '2.0', openapi: '3.0.3' }),
    ).toEqual({
      family: 'swagger',
      version: '2.0',
    });
  });

  it('defaults missing version to OpenAPI 3.0.3', () => {
    expect(detectSpecIdentity({})).toEqual(DEFAULT_OPENAPI_IDENTITY);
    expect(detectSpecIdentity(null)).toEqual(DEFAULT_OPENAPI_IDENTITY);
  });
});

describe('specIdentityFromVersion', () => {
  it('maps 2.x to swagger', () => {
    expect(specIdentityFromVersion('2.0')).toEqual({
      family: 'swagger',
      version: '2.0',
    });
  });

  it('maps 3.x to openapi', () => {
    expect(specIdentityFromVersion('3.0.3')).toEqual({
      family: 'openapi',
      version: '3.0.3',
    });
  });
});
