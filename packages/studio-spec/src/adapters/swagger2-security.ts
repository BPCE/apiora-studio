import { cloneSpecValue, isSpecRecord, readSpecString } from '../spec-record';

const OAUTH_FLOW_TO_OAS3: Record<string, string> = {
  accessCode: 'authorizationCode',
  application: 'clientCredentials',
  implicit: 'implicit',
  password: 'password',
};

const OAUTH_FLOW_TO_SWAGGER2: Record<string, string> = {
  authorizationCode: 'accessCode',
  clientCredentials: 'application',
  implicit: 'implicit',
  password: 'password',
};

export function convertSecurityDefinitionsToOas3(definitions: unknown): Record<string, unknown> {
  if (!isSpecRecord(definitions)) {
    return {};
  }

  const schemes: Record<string, unknown> = {};
  for (const [name, raw] of Object.entries(definitions)) {
    if (!isSpecRecord(raw)) {
      continue;
    }
    const type = readSpecString(raw['type']);
    if (type === 'basic') {
      schemes[name] = { type: 'http', scheme: 'basic' };
      continue;
    }
    if (type === 'apiKey') {
      schemes[name] = cloneSpecValue(raw);
      continue;
    }
    if (type === 'oauth2') {
      const swaggerFlow = readSpecString(raw['flow']);
      const oasFlow = OAUTH_FLOW_TO_OAS3[swaggerFlow] ?? 'clientCredentials';
      const flowConfig: Record<string, unknown> = {
        scopes: isSpecRecord(raw['scopes']) ? cloneSpecValue(raw['scopes']) : {},
      };
      if (raw['authorizationUrl']) {
        flowConfig['authorizationUrl'] = raw['authorizationUrl'];
      }
      if (raw['tokenUrl']) {
        flowConfig['tokenUrl'] = raw['tokenUrl'];
      }
      schemes[name] = {
        type: 'oauth2',
        flows: { [oasFlow]: flowConfig },
      };
      continue;
    }
    schemes[name] = cloneSpecValue(raw);
  }
  return schemes;
}

export function convertSecuritySchemesToSwagger2(schemes: unknown): Record<string, unknown> {
  if (!isSpecRecord(schemes)) {
    return {};
  }

  const definitions: Record<string, unknown> = {};
  for (const [name, raw] of Object.entries(schemes)) {
    if (!isSpecRecord(raw)) {
      continue;
    }
    const type = readSpecString(raw['type']);
    if (type === 'http') {
      const scheme = readSpecString(raw['scheme']);
      if (scheme === 'basic') {
        definitions[name] = { type: 'basic' };
      } else {
        definitions[name] = {
          type: 'apiKey',
          in: 'header',
          name: 'Authorization',
        };
      }
      continue;
    }
    if (type === 'apiKey') {
      definitions[name] = {
        type: 'apiKey',
        in: raw['in'] ?? 'header',
        name: raw['name'] ?? 'X-API-Key',
      };
      continue;
    }
    if (type === 'oauth2' && isSpecRecord(raw['flows'])) {
      const flows = raw['flows'];
      const flowName = Object.keys(OAUTH_FLOW_TO_SWAGGER2).find((key) => flows[key]);
      if (!flowName || !isSpecRecord(flows[flowName])) {
        continue;
      }
      const cfg = flows[flowName];
      const swaggerFlow = OAUTH_FLOW_TO_SWAGGER2[flowName];
      const def: Record<string, unknown> = {
        type: 'oauth2',
        flow: swaggerFlow,
        scopes: isSpecRecord(cfg['scopes']) ? cfg['scopes'] : {},
      };
      if (cfg['authorizationUrl']) {
        def['authorizationUrl'] = cfg['authorizationUrl'];
      }
      if (cfg['tokenUrl']) {
        def['tokenUrl'] = cfg['tokenUrl'];
      }
      definitions[name] = def;
      continue;
    }
    if (type === 'openIdConnect') {
      continue;
    }
    definitions[name] = cloneSpecValue(raw);
  }
  return definitions;
}
