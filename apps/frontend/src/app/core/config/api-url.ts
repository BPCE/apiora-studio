import { environment } from '../../../environments/environment';

/** Base URL for Nest HTTP API (origin + /v1). */
export const API_BASE_URL = `${environment.apiOrigin}${environment.apiPrefix}`;
