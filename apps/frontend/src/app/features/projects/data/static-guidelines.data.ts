/** Static workspace guidelines copied from `src/scripts/ui-common.js` (DEFAULT_GUIDELINES_CATALOG). */
export interface StaticGuidelineEntry {
  id: string;
  title: string;
  html: string;
}

const code = (value: string): string =>
  `<code class="project-guidelines-panel__code">${value}</code>`;

export const STATIC_GUIDELINES_CATALOG: StaticGuidelineEntry[] = [
  {
    id: 'pagination',
    title: 'Pagination',
    html:
      '<p>List endpoints that return collections should support consistent paging. Prefer cursor-based pagination for large, live datasets so inserts do not shift pages.</p>' +
      '<ul>' +
      `<li>Use ${code('limit')} and ${code('cursor')} (opaque token) query parameters.</li>` +
      `<li>Expose the next cursor in a response header or in a ${code('links.next')} field.</li>` +
      '<li>Avoid offset paging beyond the first few pages for hot lists.</li>' +
      '</ul>',
  },
  {
    id: 'error-format',
    title: 'Error payloads',
    html:
      '<p>Return machine-readable errors aligned with HTTP status codes. Clients should be able to log, retry, or display a safe message without parsing free text.</p>' +
      '<ul>' +
      `<li>Use a stable ${code('type')} or ${code('code')} field for program handling.</li>` +
      '<li>Follow RFC 7807 Problem Details when the stack supports it.</li>' +
      '<li>Keep field-level validation errors grouped under a single parent key when possible.</li>' +
      '</ul>',
  },
  {
    id: 'versioning',
    title: 'Versioning',
    html:
      '<p>Version the public contract explicitly so consumers can migrate without surprise.</p>' +
      '<ul>' +
      `<li>Prefer a major version in the path prefix (for example ${code('/v1')}) for simplicity in gateways and caches.</li>` +
      '<li>Alternatively document header-based negotiation and sunset headers if you rely on headers.</li>' +
      '<li>Document breaking versus additive changes in release notes linked from the API info block.</li>' +
      '</ul>',
  },
  {
    id: 'naming',
    title: 'Naming conventions',
    html:
      '<p>Use consistent names across routes, schemas, and payload fields to reduce integration mistakes.</p>' +
      '<ul>' +
      '<li>Use plural nouns for collections and singular nouns for single resources.</li>' +
      '<li>Avoid abbreviations that are not explicit in domain language.</li>' +
      '<li>Keep enum values stable and predictable across versions.</li>' +
      '</ul>',
  },
  {
    id: 'filtering',
    title: 'Filtering and sorting',
    html:
      '<p>Collection endpoints should define filter and sort behavior with clear defaults.</p>' +
      '<ul>' +
      '<li>Document supported filter fields and operators.</li>' +
      '<li>Define one deterministic default sorting strategy.</li>' +
      '<li>Reject unknown or malformed filter parameters explicitly.</li>' +
      '</ul>',
  },
  {
    id: 'idempotency',
    title: 'Idempotency',
    html:
      '<p>Write operations exposed to retries should support idempotency keys.</p>' +
      '<ul>' +
      '<li>Require an idempotency key for critical POST operations.</li>' +
      '<li>Define retention duration for replay protection.</li>' +
      '<li>Return the same response shape for replayed requests.</li>' +
      '</ul>',
  },
  {
    id: 'observability',
    title: 'Observability',
    html:
      '<p>Include traceability fields so production issues can be diagnosed quickly.</p>' +
      '<ul>' +
      '<li>Return request ids and correlation ids in headers.</li>' +
      '<li>Log consistent error codes for support triage.</li>' +
      '<li>Document operational metadata for consumer teams.</li>' +
      '</ul>',
  },
  {
    id: 'deprecation',
    title: 'Deprecation policy',
    html:
      '<p>Deprecate operations with clear timelines and migration guidance.</p>' +
      '<ul>' +
      '<li>Set deprecation flags and sunset dates in API documentation.</li>' +
      '<li>Provide replacement endpoints with examples.</li>' +
      '<li>Track consumer adoption before final removal.</li>' +
      '</ul>',
  },
];

export const STATIC_GUIDELINES_PER_PAGE = 10;
