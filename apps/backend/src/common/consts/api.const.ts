/**
 * Semantic version for Nest URI versioning (`enableVersioning` + `@Controller({ version })`).
 * The exposed path segment is `v` + this value (Nest default URI prefix), for example `v1`.
 */
export const API_VERSION = '1' as const;

/** URI segment for version 1 with Nest default URI versioning prefix (`v` + version). */
export const API_VERSION_URI_PREFIX = `v${API_VERSION}` as const;
