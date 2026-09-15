import { createEmptyEndpoint } from '@apiora/studio-spec';

import { resolveEndpointsLintFocusTarget } from './project-endpoints-lint-navigation.util';

const endpoint = createEmptyEndpoint('List orders');
endpoint.id = 'ep-1';
endpoint.path = '/orders';
endpoint.method = 'GET';

describe('resolveEndpointsLintFocusTarget', () => {
  it('focuses the operationId field for operationId diagnostics', () => {
    expect(
      resolveEndpointsLintFocusTarget(
        {
          path: '#/paths/~1orders/get/operationId',
          code: 'operation-operationId',
          message: 'Operation must have "operationId".',
        },
        [endpoint],
      ),
    ).toEqual({
      endpointId: 'ep-1',
      fieldId: 'endpoint-ep-1-operationId',
      detailTab: 'infos',
    });
  });

  it('focuses the tag field for operation tags diagnostics', () => {
    expect(
      resolveEndpointsLintFocusTarget(
        {
          path: '#/paths/~1orders/get/tags',
          code: 'operation-tags',
          message: 'Operation must have a tag.',
        },
        [endpoint],
      ),
    ).toEqual({
      endpointId: 'ep-1',
      fieldId: 'endpoint-ep-1-tag',
      detailTab: 'infos',
    });
  });

  it('focuses the first endpoint missing operationId for generic runtime errors', () => {
    const secondEndpoint = createEmptyEndpoint('Create a pet');
    secondEndpoint.id = 'ep-2';
    secondEndpoint.path = '/pets';
    secondEndpoint.method = 'POST';
    secondEndpoint.operationId = 'pets_create';

    expect(
      resolveEndpointsLintFocusTarget(
        {
          path: '#/paths',
          code: 'spectral-ruleset-runtime',
          message:
            'Ruleset rule "validateOpIDNaming" requires operationId on every operation.',
        },
        [endpoint, secondEndpoint],
      ),
    ).toEqual({
      endpointId: 'ep-1',
      fieldId: 'endpoint-ep-1-operationId',
      detailTab: 'infos',
    });
  });
});
