export const environment = {
  production: true,
  // Empty origin: the browser calls /v1 on the same host that serves the SPA.
  // nginx (apps/frontend/nginx.conf) reverse-proxies /v1 to the backend service,
  // so the production image is environment-agnostic.
  apiOrigin: '',
  apiPrefix: '/v1',
  // Fallback when /config.json is missing (Docker sets DOCS_URL at runtime).
  docsUrl: 'https://docs.apiora.studio',
};
