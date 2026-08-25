import { prefersRawYaml } from '../prefers-raw-yaml.util';

describe('prefersRawYaml', () => {
  it('keeps the JSON envelope when Accept is missing or JSON', () => {
    expect(prefersRawYaml(undefined)).toBe(false);
    expect(prefersRawYaml('')).toBe(false);
    expect(prefersRawYaml('application/json')).toBe(false);
    expect(prefersRawYaml('application/json, text/plain, */*')).toBe(false);
  });

  it('selects raw YAML when Accept names a YAML media type', () => {
    expect(prefersRawYaml('text/yaml')).toBe(true);
    expect(prefersRawYaml('application/yaml')).toBe(true);
    expect(prefersRawYaml('application/x-yaml')).toBe(true);
  });

  it('prefers JSON when both are listed with equal or higher JSON quality', () => {
    expect(prefersRawYaml('application/json, text/yaml')).toBe(false);
    expect(prefersRawYaml('text/yaml;q=0.8, application/json')).toBe(false);
  });

  it('prefers YAML when it has a higher quality than JSON', () => {
    expect(prefersRawYaml('text/yaml, application/json;q=0.9')).toBe(true);
  });
});
