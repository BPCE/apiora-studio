/**
 * Semantic version for Nest URI versioning (`enableVersioning` + `@Controller({ version })`).
 * The exposed path segment is `v` + this value (Nest default URI prefix), for example `v1`.
 */
export const API_VERSION = '1' as const;

/** URI segment for version 1 with Nest default URI versioning prefix (`v` + version). */
export const API_VERSION_URI_PREFIX = `v${API_VERSION}` as const;

/**
 * Max JSON / urlencoded request body size for Express body-parser.
 * Default Express limit (100kb) rejects large OpenAPI imports (PUT /projects/:id/spec).
 */
export const HTTP_REQUEST_BODY_LIMIT = '15mb' as const;
