import { contractExportFilename } from './contract-export-filename';

const CONTRACT = 'openapi: 3.0.3\ninfo:\n  title: swiftGpiTracker\n  version: 1.2.0\npaths: {}\n';

describe('contractExportFilename', () => {
  it.each([
    ['swiftGpiTracker', 'swift-gpi-tracker'],
    ['swift Gpi Tracker', 'swift-gpi-tracker'],
    ['SwiftGPITracker', 'swift-gpi-tracker'],
    ['CustomerPayment', 'customer-payment'],
    ['Customer API', 'customer-api'],
    ['AccountManagement', 'account-management'],
    ['customer_payment', 'customer-payment'],
    ['customer-payment', 'customer-payment'],
    ['  Customer   API  ', 'customer-api'],
    ['SEPAHTTPPayment', 'sepahttp-payment'],
    ['HTTPServer', 'http-server'],
    ['Échéance / API:*?<>|', 'echeance-api'],
    ['---', 'openapi'],
  ])('normalizes %s', (title, expected) => {
    const content = JSON.stringify({ openapi: '3.0.3', info: { title, version: '1.2.0' } });
    expect(contractExportFilename(content, 'yaml')).toBe(`${expected}-v1-oas3.yaml`);
  });

  it.each(['1.0.0', '1.5.2', '1.0.0-rc1', '1.0.0+build.42'])(
    'extracts the major of %s',
    (version) => {
      expect(contractExportFilename(CONTRACT.replace('1.2.0', version), 'yaml')).toBe(
        'swift-gpi-tracker-v1-oas3.yaml',
      );
    },
  );

  it.each(['3.0.0', '3.0.3', '3.1.0'])('detects OpenAPI %s', (version) => {
    expect(contractExportFilename(CONTRACT.replace('3.0.3', version), 'yaml')).toBe(
      'swift-gpi-tracker-v1-oas3.yaml',
    );
  });

  it.each(['"2.0"', '2.0'])('detects Swagger %s', (version) => {
    expect(
      contractExportFilename(CONTRACT.replace('openapi: 3.0.3', `swagger: ${version}`), 'yaml'),
    ).toBe('swift-gpi-tracker-v1-oas2.yaml');
  });

  it('uses the exported historical version', () => {
    expect(contractExportFilename(CONTRACT, 'yaml')).toBe('swift-gpi-tracker-v1-oas3.yaml');
    expect(contractExportFilename(CONTRACT.replace('1.2.0', '3.0.0-rc1'), 'yaml')).toBe(
      'swift-gpi-tracker-v3-oas3.yaml',
    );
  });

  it.each(['{}', 'null', '[]', 'info: [unclosed'])(
    'handles missing or invalid documents: %s',
    (content) => {
      expect(contractExportFilename(content, 'yaml')).toBe('openapi.yaml');
    },
  );

  it.each(['latest', '1.invalid', '-1.0.0', '01.2.0', ''])(
    'omits invalid API versions: %s',
    (version) => {
      expect(
        contractExportFilename(CONTRACT.replace('1.2.0', JSON.stringify(version)), 'yaml'),
      ).toBe('swift-gpi-tracker-oas3.yaml');
    },
  );

  it('omits missing and invalid specification versions without using detector defaults', () => {
    for (const identity of [{}, { openapi: 'invalid' }, { swagger: false }]) {
      expect(
        contractExportFilename(
          JSON.stringify({ ...identity, info: { title: 'Customer API', version: '2.0.0' } }),
          'yaml',
        ),
      ).toBe('customer-api-v2.yaml');
    }
  });

  it('supports JSON without changing the source', () => {
    expect(contractExportFilename(CONTRACT, 'json')).toBe('swift-gpi-tracker-v1-oas3.json');
  });
});
