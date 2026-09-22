import { describe, expect, it } from 'vitest';

import {
  httpErrorStatusOptionsForCode,
  httpStatusLabel,
  httpStatusOptionsForCode,
  isErrorHttpStatusCode,
  OPENAPI_ERROR_STATUS_OPTIONS,
  OPENAPI_HTTP_STATUS_OPTIONS,
} from './http-status';

describe('http-status', () => {
  it('maps known HTTP codes to their labels', () => {
    expect(httpStatusLabel('200')).toBe('OK');
    expect(httpStatusLabel(' 201 ')).toBe('Created');
    expect(httpStatusLabel('404')).toBe('Not Found');
    expect(httpStatusLabel('500')).toBe('Internal Server Error');
    expect(httpStatusLabel('999')).toBe('');
  });

  it('treats 4xx and 5xx as error status codes', () => {
    expect(isErrorHttpStatusCode('200')).toBe(false);
    expect(isErrorHttpStatusCode('399')).toBe(false);
    expect(isErrorHttpStatusCode('400')).toBe(true);
    expect(isErrorHttpStatusCode('500')).toBe(true);
  });

  it('offers only 1xx, 2xx and 3xx in the Output dropdown', () => {
    const options = httpStatusOptionsForCode('200');
    expect(options.every((option) => Number(option.code) < 400)).toBe(true);
    expect(options.some((option) => option.code === '100')).toBe(true);
    expect(options.some((option) => option.code === '304')).toBe(true);
    expect(options.some((option) => option.code === '404')).toBe(false);
    expect(options.some((option) => option.code === '500')).toBe(false);
    expect(options).toEqual([...OPENAPI_HTTP_STATUS_OPTIONS]);
  });

  it('offers only 4xx and 5xx in the Errors dropdown', () => {
    const options = httpErrorStatusOptionsForCode('400');
    expect(options.every((option) => Number(option.code) >= 400)).toBe(true);
    expect(options.some((option) => option.code === '404')).toBe(true);
    expect(options.some((option) => option.code === '500')).toBe(true);
    expect(options.some((option) => option.code === '200')).toBe(false);
    expect(options).toEqual([...OPENAPI_ERROR_STATUS_OPTIONS]);
  });

  it('keeps a custom code visible in the matching dropdown', () => {
    const custom = httpStatusOptionsForCode('299');
    expect(custom[0]).toEqual({ code: '299', label: '299' });
    expect(custom.filter((option) => option.code === '200')).toHaveLength(1);

    const customError = httpErrorStatusOptionsForCode('599');
    expect(customError[0]).toEqual({ code: '599', label: '599' });
    expect(customError.some((option) => option.code === '200')).toBe(false);
  });
});
