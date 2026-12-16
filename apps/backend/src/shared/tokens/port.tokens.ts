import type { InjectionToken } from '@nestjs/common';

/** Feature module ports */
export const WORKSPACE_PORT: InjectionToken = Symbol('WORKSPACE_PORT');
export const GUIDELINE_PORT: InjectionToken = Symbol('GUIDELINE_PORT');
export const INFO_EXTENSION_PORT: InjectionToken = Symbol(
  'INFO_EXTENSION_PORT',
);
export const RULESET_PORT: InjectionToken = Symbol('RULESET_PORT');
export const PROJECT_PORT: InjectionToken = Symbol('PROJECT_PORT');
export const PROJECT_LINT_PORT: InjectionToken = Symbol('PROJECT_LINT_PORT');

/** Shared technical ports (implemented in infrastructure) */
export const STORAGE_INITIALIZATION_LOCK_PORT: InjectionToken = Symbol(
  'STORAGE_INITIALIZATION_LOCK_PORT',
);
export const STORAGE_PORT: InjectionToken = Symbol('STORAGE_PORT');
export const SPECTRAL_RUNNER_PORT: InjectionToken = Symbol(
  'SPECTRAL_RUNNER_PORT',
);
export const PASSWORD_HASHER_PORT: InjectionToken = Symbol(
  'PASSWORD_HASHER_PORT',
);
export const TOKEN_ISSUER_PORT: InjectionToken = Symbol('TOKEN_ISSUER_PORT');
export const APP_CONFIG_PORT: InjectionToken = Symbol('APP_CONFIG_PORT');
export const RULESET_CACHE_PORT: InjectionToken = Symbol('RULESET_CACHE_PORT');
export const ACTIVE_RULESET_USAGE_PORT: InjectionToken = Symbol(
  'ACTIVE_RULESET_USAGE_PORT',
);

export const SPEC_SNAPSHOT_PORT = Symbol('SpecSnapshotPort');
export const SPEC_REVISION_PORT = Symbol('SpecRevisionPort');

export const RULESET_VERSION_PORT = Symbol('RULESET_VERSION_PORT');
export const RULESET_BUNDLE_PORT = Symbol('RULESET_BUNDLE_PORT');

export const CHECK_JOB_PORT: InjectionToken = Symbol('CHECK_JOB_PORT');
