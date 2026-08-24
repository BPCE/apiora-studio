export const DEFAULT_GUIDELINES: ReadonlyArray<{ title: string; content: string }> = [
  {
    title: 'Pagination',
    content:
      'List endpoints that return collections should support consistent paging. Prefer cursor-based pagination for large, live datasets so inserts do not shift pages.\n\n' +
      '- Use `limit` and `cursor` (opaque token) query parameters.\n' +
      '- Expose the next cursor in a response header or in a `links.next` field.\n' +
      '- Avoid offset paging beyond the first few pages for hot lists.',
  },
  {
    title: 'Error payloads',
    content:
      'Return machine-readable errors aligned with HTTP status codes. Clients should be able to log, retry, or display a safe message without parsing free text.\n\n' +
      '- Use a stable `type` or `code` field for program handling.\n' +
      '- Follow RFC 7807 Problem Details when the stack supports it.\n' +
      '- Keep field-level validation errors grouped under a single parent key when possible.',
  },
  {
    title: 'Versioning',
    content:
      'Version the public contract explicitly so consumers can migrate without surprise.\n\n' +
      '- Prefer a major version in the path prefix (for example `/v1`) for simplicity in gateways and caches.\n' +
      '- Alternatively document header-based negotiation and sunset headers if you rely on headers.\n' +
      '- Document breaking versus additive changes in release notes linked from the API info block.',
  },
  {
    title: 'Naming conventions',
    content:
      'Use consistent names across routes, schemas, and payload fields to reduce integration mistakes.\n\n' +
      '- Use plural nouns for collections and singular nouns for single resources.\n' +
      '- Avoid abbreviations that are not explicit in domain language.\n' +
      '- Keep enum values stable and predictable across versions.',
  },
  {
    title: 'Filtering and sorting',
    content:
      'Collection endpoints should define filter and sort behavior with clear defaults.\n\n' +
      '- Document supported filter fields and operators.\n' +
      '- Define one deterministic default sorting strategy.\n' +
      '- Reject unknown or malformed filter parameters explicitly.',
  },
  {
    title: 'Idempotency',
    content:
      'Write operations exposed to retries should support idempotency keys.\n\n' +
      '- Require an idempotency key for critical POST operations.\n' +
      '- Define retention duration for replay protection.\n' +
      '- Return the same response shape for replayed requests.',
  },
  {
    title: 'Observability',
    content:
      'Include traceability fields so production issues can be diagnosed quickly.\n\n' +
      '- Return request ids and correlation ids in headers.\n' +
      '- Log consistent error codes for support triage.\n' +
      '- Document operational metadata for consumer teams.',
  },
  {
    title: 'Deprecation policy',
    content:
      'Deprecate operations with clear timelines and migration guidance.\n\n' +
      '- Set deprecation flags and sunset dates in API documentation.\n' +
      '- Provide replacement endpoints with examples.\n' +
      '- Track consumer adoption before final removal.',
  },
];
