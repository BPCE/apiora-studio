export type ThemeMode = 'light' | 'dark';

export interface ColorScale {
  readonly [step: string]: string;
}

export interface ApioraTokens {
  readonly color: {
    readonly brand: {
      readonly indigo: string;
      readonly violet: string;
      readonly purple: string;
      readonly pink: string;
    };
    readonly primary: ColorScale;
    readonly neutral: ColorScale;
    readonly success: { readonly '500': string; readonly bg: string };
    readonly warning: { readonly '500': string; readonly bg: string };
    readonly danger: { readonly '500': string; readonly bg: string };
    readonly info: { readonly '500': string; readonly bg: string };
    readonly page: { readonly light: string; readonly dark: string };
  };
  readonly font: {
    readonly display: string;
    readonly sans: string;
    readonly mono: string;
    readonly size: Record<string, string>;
    readonly weight: Record<string, number>;
  };
  readonly space: Record<string, string>;
  readonly radius: Record<string, string>;
  readonly shadow: Record<string, string>;
  readonly zIndex: Record<string, number>;
  readonly motion: {
    readonly duration: Record<string, string>;
    readonly easing: Record<string, string>;
  };
}
