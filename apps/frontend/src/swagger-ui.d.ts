declare module 'swagger-ui-dist/swagger-ui-bundle.js' {
  interface SwaggerUiInstance {
    specActions?: {
      updateSpec: (spec: string) => void;
      updateJsonSpec?: (spec: Record<string, unknown>) => void;
    };
  }

  interface SwaggerUiBundleOptions {
    dom_id?: string;
    domNode?: HTMLElement;
    spec?: Record<string, unknown>;
    deepLinking?: boolean;
    presets?: unknown[];
    layout?: string;
    onComplete?: () => void;
  }

  interface SwaggerUiBundle {
    (options: SwaggerUiBundleOptions): SwaggerUiInstance;
    presets: {
      apis: unknown;
    };
    SwaggerUIStandalonePreset: unknown;
  }

  const SwaggerUIBundle: SwaggerUiBundle;
  export default SwaggerUIBundle;
}
