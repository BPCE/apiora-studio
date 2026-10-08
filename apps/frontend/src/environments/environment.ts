export const environment = {
  production: false,
  // Full API origin in local dev (CORS on Nest). No Angular proxy.
  apiOrigin: 'http://localhost:3000',
  apiPrefix: '/v1',
  // Local Docusaurus (`pnpm docs:dev`). Docker/nginx overrides via DOCS_URL -> /config.json.
  docsUrl: 'http://localhost:3001',
};
