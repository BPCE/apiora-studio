import { cloneSpecValue, isSpecRecord, readSpecString, readSpecStringArray } from '../spec-record';
import {
  PARAM_SCHEMA_KEYS,
  convertFormDataParamToSchema,
  convertHeadersToOas3,
  convertHeadersToSwagger2,
  convertParameterToOas3,
  convertParameterToSwagger2,
} from './swagger2-params';

const HTTP_OPERATIONS = ['get', 'put', 'post', 'delete', 'options', 'head', 'patch'] as const;

function firstMediaType(types: string[] | undefined, fallback: string): string {
  return types?.[0] || fallback;
}

function pickContentSchema(content: unknown): { mediaType: string; schema: unknown } | null {
  if (!isSpecRecord(content)) {
    return null;
  }
  const preferred = ['application/json', 'application/vnd.api+json'];
  for (const type of preferred) {
    const media = content[type];
    if (isSpecRecord(media) && 'schema' in media) {
      return { mediaType: type, schema: media['schema'] };
    }
  }
  for (const [type, media] of Object.entries(content)) {
    if (isSpecRecord(media) && 'schema' in media) {
      return { mediaType: type, schema: media['schema'] };
    }
  }
  return null;
}

function convertResponsesToOas3(responses: unknown, mediaType: string): Record<string, unknown> {
  if (!isSpecRecord(responses)) {
    return {};
  }

  const next: Record<string, unknown> = {};
  for (const [code, response] of Object.entries(responses)) {
    if (!isSpecRecord(response)) {
      next[code] = response;
      continue;
    }

    const converted = cloneSpecValue(response);
    if (converted['headers']) {
      converted['headers'] = convertHeadersToOas3(converted['headers']);
    }
    if ('schema' in converted && !isSpecRecord(converted['content'])) {
      converted['content'] = {
        [mediaType]: { schema: converted['schema'] },
      };
      delete converted['schema'];
    }
    next[code] = converted;
  }
  return next;
}

function convertResponsesToSwagger2(responses: unknown): Record<string, unknown> {
  if (!isSpecRecord(responses)) {
    return {};
  }

  const next: Record<string, unknown> = {};
  for (const [code, response] of Object.entries(responses)) {
    if (!isSpecRecord(response)) {
      next[code] = response;
      continue;
    }

    const converted = cloneSpecValue(response);
    if (converted['headers']) {
      converted['headers'] = convertHeadersToSwagger2(converted['headers']);
    }
    const picked = pickContentSchema(converted['content']);
    if (picked) {
      converted['schema'] = picked.schema;
      delete converted['content'];
    }
    next[code] = converted;
  }
  return next;
}

function convertOperationToOas3(
  operation: Record<string, unknown>,
  globals: { consumes?: string[]; produces?: string[] },
): Record<string, unknown> {
  const op = cloneSpecValue(operation);
  const consumes = readSpecStringArray(op['consumes']) ?? globals.consumes;
  const produces = readSpecStringArray(op['produces']) ?? globals.produces;
  const mediaIn = firstMediaType(consumes, 'application/json');
  const mediaOut = firstMediaType(produces, 'application/json');

  const parametersRaw = Array.isArray(op['parameters']) ? op['parameters'] : [];
  const kept: Record<string, unknown>[] = [];
  const formProperties: Record<string, unknown> = {};
  const formRequired: string[] = [];
  let bodyParam: Record<string, unknown> | null = null;
  let formMedia = mediaIn;

  for (const entry of parametersRaw) {
    if (!isSpecRecord(entry)) {
      continue;
    }
    if (typeof entry['$ref'] === 'string') {
      kept.push(cloneSpecValue(entry));
      continue;
    }

    const location = readSpecString(entry['in']);
    if (location === 'body') {
      bodyParam = cloneSpecValue(entry);
      continue;
    }
    if (location === 'formData') {
      const name = readSpecString(entry['name']);
      if (!name) {
        continue;
      }
      formProperties[name] = convertFormDataParamToSchema(entry);
      if (entry['required'] === true) {
        formRequired.push(name);
      }
      if (entry['type'] === 'file') {
        formMedia = 'multipart/form-data';
      } else if (!consumes?.length) {
        formMedia = 'application/x-www-form-urlencoded';
      }
      continue;
    }

    kept.push(convertParameterToOas3(entry));
  }

  if (kept.length > 0) {
    op['parameters'] = kept;
  } else {
    delete op['parameters'];
  }

  if (bodyParam) {
    const requestBody: Record<string, unknown> = {
      content: {
        [mediaIn]: {
          schema: bodyParam['schema'] ?? {},
        },
      },
    };
    if (bodyParam['required'] === true) {
      requestBody['required'] = true;
    }
    const description = readSpecString(bodyParam['description']);
    if (description) {
      requestBody['description'] = description;
    }
    op['requestBody'] = requestBody;
  } else if (Object.keys(formProperties).length > 0) {
    const schema: Record<string, unknown> = {
      type: 'object',
      properties: formProperties,
    };
    if (formRequired.length > 0) {
      schema['required'] = formRequired;
    }
    op['requestBody'] = {
      required: formRequired.length > 0,
      content: {
        [formMedia]: { schema },
      },
    };
  }

  if (isSpecRecord(op['responses'])) {
    op['responses'] = convertResponsesToOas3(op['responses'], mediaOut);
  }

  delete op['consumes'];
  delete op['produces'];
  return op;
}

function isFormMediaType(mediaType: string): boolean {
  return (
    mediaType.includes('multipart/form-data') ||
    mediaType.includes('application/x-www-form-urlencoded')
  );
}

function convertOperationToSwagger2(operation: Record<string, unknown>): Record<string, unknown> {
  const op = cloneSpecValue(operation);
  const parameters: Record<string, unknown>[] = Array.isArray(op['parameters'])
    ? op['parameters']
        .filter((entry): entry is Record<string, unknown> => isSpecRecord(entry))
        .map((entry) => convertParameterToSwagger2(entry))
    : [];

  const requestBody = isSpecRecord(op['requestBody']) ? op['requestBody'] : null;
  if (requestBody) {
    const picked = pickContentSchema(requestBody['content']);
    if (picked && isFormMediaType(picked.mediaType) && isSpecRecord(picked.schema)) {
      const properties = isSpecRecord(picked.schema['properties'])
        ? picked.schema['properties']
        : {};
      const required = Array.isArray(picked.schema['required'])
        ? picked.schema['required'].map((name) => String(name))
        : [];
      for (const [name, schema] of Object.entries(properties)) {
        const param: Record<string, unknown> = {
          name,
          in: 'formData',
          required: required.includes(name),
        };
        if (isSpecRecord(schema)) {
          if (schema['format'] === 'binary') {
            param['type'] = 'file';
          } else {
            for (const key of PARAM_SCHEMA_KEYS) {
              if (key in schema) {
                param[key] = schema[key];
              }
            }
          }
          if (typeof schema['description'] === 'string') {
            param['description'] = schema['description'];
          }
        }
        parameters.push(param);
      }
      if (picked.mediaType.includes('multipart')) {
        op['consumes'] = ['multipart/form-data'];
      } else {
        op['consumes'] = ['application/x-www-form-urlencoded'];
      }
    } else if (picked) {
      const body: Record<string, unknown> = {
        name: 'body',
        in: 'body',
        schema: picked.schema ?? {},
      };
      if (requestBody['required'] === true) {
        body['required'] = true;
      }
      const description = readSpecString(requestBody['description']);
      if (description) {
        body['description'] = description;
      }
      parameters.push(body);
    }
    delete op['requestBody'];
  }

  if (parameters.length > 0) {
    op['parameters'] = parameters;
  } else {
    delete op['parameters'];
  }

  if (isSpecRecord(op['responses'])) {
    op['responses'] = convertResponsesToSwagger2(op['responses']);
  }

  return op;
}

export function convertPathItemToOas3(
  pathItem: Record<string, unknown>,
  globals: { consumes?: string[]; produces?: string[] },
): Record<string, unknown> {
  const next = cloneSpecValue(pathItem);
  if (Array.isArray(next['parameters'])) {
    next['parameters'] = next['parameters']
      .filter((entry): entry is Record<string, unknown> => isSpecRecord(entry))
      .map((entry) =>
        readSpecString(entry['in']) === 'body' || readSpecString(entry['in']) === 'formData'
          ? entry
          : convertParameterToOas3(entry),
      );
  }

  for (const method of HTTP_OPERATIONS) {
    if (!isSpecRecord(next[method])) {
      continue;
    }
    next[method] = convertOperationToOas3(next[method], globals);
  }

  return next;
}

export function convertPathItemToSwagger2(
  pathItem: Record<string, unknown>,
): Record<string, unknown> {
  const next = cloneSpecValue(pathItem);
  if (Array.isArray(next['parameters'])) {
    next['parameters'] = next['parameters']
      .filter((entry): entry is Record<string, unknown> => isSpecRecord(entry))
      .map((entry) => convertParameterToSwagger2(entry));
  }

  for (const method of HTTP_OPERATIONS) {
    if (!isSpecRecord(next[method])) {
      continue;
    }
    next[method] = convertOperationToSwagger2(next[method]);
  }

  return next;
}

export function convertRootResponsesToOas3(responses: unknown): Record<string, unknown> {
  return convertResponsesToOas3(responses, 'application/json');
}

export function convertRootResponsesToSwagger2(responses: unknown): Record<string, unknown> {
  return convertResponsesToSwagger2(responses);
}
