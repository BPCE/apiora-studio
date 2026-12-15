export {
  EMPTY_OPENAPI_YAML,
  createEmptyOpenApiPreviewDocument,
  isBlankOpenApiYaml,
  tryParseOpenApiPreviewDocument,
} from './project-spec-session.parse';

export {
  mergeInfoPreserveUnknown,
  replaceYamlRootMapping,
  patchOpenApiYamlInfoTitle,
  patchOpenApiYamlInfoScalar,
  mergePathsRich,
  mergeComponentsRich,
  mergeFormExportIntoLockedDocument,
  type FormExportMergeOptions,
} from './project-spec-session.merge';

export {
  mergeOpenApiWithStudioExtensions,
  resolveHydrateContent,
  peekSessionHydrateYaml,
} from './project-spec-session.hydrate';

export {
  applyCodeEditorYaml,
  applyFormExport,
  applySecurityFormEdit,
  hydrateSessionFromServer,
  bootstrapSessionAfterPageHydrate,
  resolveEditorYaml,
  resolveSwaggerDoc,
} from './project-spec-session.write';
