# Changelog

## [0.30.0](https://github.com/BPCE/apiora-studio/compare/v0.35.4...v0.30.0) (2026-12-17)


### Features

* **admin:** add markdown guidelines CRUD and move version badges to nav ([#24](https://github.com/BPCE/apiora-studio/issues/24)) ([4c1bd62](https://github.com/BPCE/apiora-studio/commit/4c1bd62d1d06a8536a9430f27866b921ac668859))
* **admin:** import guidelines from markdown and improve list tables ([#102](https://github.com/BPCE/apiora-studio/issues/102)) ([03cea56](https://github.com/BPCE/apiora-studio/commit/03cea5613eb2ded0e557fb6b4954f90499d1cc1f))
* **admin:** remove guideline content character limit ([#94](https://github.com/BPCE/apiora-studio/issues/94)) ([f3e61ef](https://github.com/BPCE/apiora-studio/commit/f3e61ef1d393e6c2ba9c73819dcdff6eb3d8a85a))
* **admin:** rework console UI with workspace nav and modals ([#74](https://github.com/BPCE/apiora-studio/issues/74)) ([4437e77](https://github.com/BPCE/apiora-studio/commit/4437e773c5585d0221ee6ed24e1f97118e6b4866))
* **ci:** add monorepo quality and release automation ([#4](https://github.com/BPCE/apiora-studio/issues/4)) ([9528ff2](https://github.com/BPCE/apiora-studio/commit/9528ff2356d1d33f00bfa974dd41bfbef25cbb03))
* **ci:** publish the docs image with releases ([#188](https://github.com/BPCE/apiora-studio/issues/188)) ([0bb3164](https://github.com/BPCE/apiora-studio/commit/0bb31640592975b004a93eb480609fe3babcc3d9))
* **endpoints:** pick error model and show format in schema tree ([#105](https://github.com/BPCE/apiora-studio/issues/105)) ([572be95](https://github.com/BPCE/apiora-studio/commit/572be95f6f634f489c19e333760720a39f329dbd))
* **frontend:** standardize contract export filenames ([#176](https://github.com/BPCE/apiora-studio/issues/176)) ([acac9fb](https://github.com/BPCE/apiora-studio/commit/acac9fbc96255d01510a8764342330d6bea2790b))
* **guidelines:** add catalogue drag-and-drop order ([#107](https://github.com/BPCE/apiora-studio/issues/107)) ([a1fb5cd](https://github.com/BPCE/apiora-studio/commit/a1fb5cd91c7ff0d681f17366611a9212e130e4de))
* **guidelines:** add search with autocomplete in project panel ([#124](https://github.com/BPCE/apiora-studio/issues/124)) ([813cfa4](https://github.com/BPCE/apiora-studio/commit/813cfa43715a735fb4176355b1098d163181c229))
* **guidelines:** persist the catalog in PostgreSQL via REST ([#34](https://github.com/BPCE/apiora-studio/issues/34)) ([ef08897](https://github.com/BPCE/apiora-studio/commit/ef08897f54866e2ddc27edd3cb0dadc17c98f489))
* **lint:** page lint diagnostics and cache summary reads ([#161](https://github.com/BPCE/apiora-studio/issues/161)) ([bd75d22](https://github.com/BPCE/apiora-studio/commit/bd75d22db55be4ffc0c6ae2c50292e058c44dfe7))
* **lint:** run Spectral on a durable queue with immutable snapshots ([#145](https://github.com/BPCE/apiora-studio/issues/145)) ([fd27cfe](https://github.com/BPCE/apiora-studio/commit/fd27cfe8d0dd7777633688e65c300e63cf0f14da))
* **modeling:** preserve contract integrity and improve editing workflows ([#178](https://github.com/BPCE/apiora-studio/issues/178)) ([83ba0f5](https://github.com/BPCE/apiora-studio/commit/83ba0f548a7b32471b2cbcae4de246a984c339ac))
* **oas-check:** align OAS Check with journey Spectral catalogue ([#109](https://github.com/BPCE/apiora-studio/issues/109)) ([ec8e256](https://github.com/BPCE/apiora-studio/commit/ec8e2569ef9f2c42c4e8f703f952fceb55d87670))
* **oas-tools:** add Diff, Check, and Edit workspace tools ([#22](https://github.com/BPCE/apiora-studio/issues/22)) ([9b0f0bb](https://github.com/BPCE/apiora-studio/commit/9b0f0bbd4c8e96f7576a49f2c1b118408f191974))
* **projects:** add POST /v1/projects/import for YAML/JSON OpenAPI ([#36](https://github.com/BPCE/apiora-studio/issues/36)) ([4f97767](https://github.com/BPCE/apiora-studio/commit/4f97767f8029e8c5ce70d90e59b3ef42cf15c468))
* **projects:** bind activeRulesetId to Spectral lint ([#44](https://github.com/BPCE/apiora-studio/issues/44)) ([ee05a38](https://github.com/BPCE/apiora-studio/commit/ee05a38be9a0a51436f7418a8bd6af3dcd484017))
* **rulesets:** add admin Spectral ruleset catalogue ([#43](https://github.com/BPCE/apiora-studio/issues/43)) ([577b8ad](https://github.com/BPCE/apiora-studio/commit/577b8ad887b31aac181e3bec43a45992d84bf524))
* **rulesets:** git source import, sync, and workspace picker UX ([#51](https://github.com/BPCE/apiora-studio/issues/51)) ([0fd4a9a](https://github.com/BPCE/apiora-studio/commit/0fd4a9ae9c50b912b03158e5357df9c44c2929c5))
* **rulesets:** seed three BPCE platform presets from one repo ([#119](https://github.com/BPCE/apiora-studio/issues/119)) ([0330ef4](https://github.com/BPCE/apiora-studio/commit/0330ef41ac1dddf5ef342623d31eed8fd080724b))
* **rulesets:** support private Git clones with HTTPS token auth ([#56](https://github.com/BPCE/apiora-studio/issues/56)) ([c6e3511](https://github.com/BPCE/apiora-studio/commit/c6e3511645197ff4829a2f5390e83c6ee4a96dce))
* **spec:** round-trip Swagger 2.0 without upgrading to OpenAPI 3 ([#18](https://github.com/BPCE/apiora-studio/issues/18)) ([719b557](https://github.com/BPCE/apiora-studio/commit/719b557c80445312e746c54488fc6ff29ad83776))
* **studio:** add Paths reordering, schema compatibility and shared lint status ([#182](https://github.com/BPCE/apiora-studio/issues/182)) ([6e484f2](https://github.com/BPCE/apiora-studio/commit/6e484f2d17076fd65d44a0507e55e5a1fe994265))
* **studio:** align versions, sort Modeling lists and package docs ([#184](https://github.com/BPCE/apiora-studio/issues/184)) ([07fdfa0](https://github.com/BPCE/apiora-studio/commit/07fdfa04999c4a75d13280219bf5565334fb4dd6))
* **studio:** docs runtime URL, landing Admin, and projects list UX ([#86](https://github.com/BPCE/apiora-studio/issues/86)) ([5d16c44](https://github.com/BPCE/apiora-studio/commit/5d16c443b6a4d3371d73b82a3eec4db1f29487cd))
* **studio:** endpoint errors list, API/route tags, and Swagger 2 import ([#89](https://github.com/BPCE/apiora-studio/issues/89)) ([60988ff](https://github.com/BPCE/apiora-studio/commit/60988ff41427ef21dceb0c78b384f7db9742b97d))
* **studio:** OAS 3.1 create/import and modeling UX polish ([#91](https://github.com/BPCE/apiora-studio/issues/91)) ([7bc4129](https://github.com/BPCE/apiora-studio/commit/7bc41296f92247f0faaf8449ad5b9aa7ccbe5cad))
* **studio:** publish internal info x-extensions from admin ([4256863](https://github.com/BPCE/apiora-studio/commit/42568631b34063f440c63816ecd5e7aaa5df5ba6))
* **studio:** show linter elapsed time and English run meta ([#154](https://github.com/BPCE/apiora-studio/issues/154)) ([29f081e](https://github.com/BPCE/apiora-studio/commit/29f081ea99e3ef10b84bf13cbb3a19d9f6eb1014))
* **workspace:** open the hub Linter card on a Spectral overview ([#32](https://github.com/BPCE/apiora-studio/issues/32)) ([e54d4e1](https://github.com/BPCE/apiora-studio/commit/e54d4e1a0ea585804528dd6e9d4e3bb6c2288690))
* **workspace:** pick project Spectral ruleset on Linter page ([#45](https://github.com/BPCE/apiora-studio/issues/45)) ([107d8b1](https://github.com/BPCE/apiora-studio/commit/107d8b12f5568c386413a629e1cca54a134422c3))
* **workspace:** reload the hub after switching workspace ([#20](https://github.com/BPCE/apiora-studio/issues/20)) ([e8080b3](https://github.com/BPCE/apiora-studio/commit/e8080b34e851947d8d28583891e7e43589e04680))
* **workspace:** show admin-published guidelines in the hub ([#28](https://github.com/BPCE/apiora-studio/issues/28)) ([bb5faf3](https://github.com/BPCE/apiora-studio/commit/bb5faf3110655c23e372be85016899d7fd461e68))
* **workspace:** start guidelines empty and polish the hub reader ([#29](https://github.com/BPCE/apiora-studio/issues/29)) ([6d7f3cb](https://github.com/BPCE/apiora-studio/commit/6d7f3cb3ccb2dbdfad569ddaba67ebb02cbb4fd3))


### Bug Fixes

* **backend:** format health version ApiOkResponse for prettier ([#14](https://github.com/BPCE/apiora-studio/issues/14)) ([2dc408f](https://github.com/BPCE/apiora-studio/commit/2dc408f9544d5b434913e79787d3c13aa8427ae1))
* **ci:** allow draft release visibility when tagging images ([#9](https://github.com/BPCE/apiora-studio/issues/9)) ([b498b2d](https://github.com/BPCE/apiora-studio/commit/b498b2d51e13fc8edc435e22e1222f6df4405968))
* **ci:** skip artifact attestations until the repo is public ([#7](https://github.com/BPCE/apiora-studio/issues/7)) ([3798dd9](https://github.com/BPCE/apiora-studio/commit/3798dd98856f6f3a6f9852c01c1aad65a758e5f0))
* **deps:** patch Dependabot alerts for Angular, grpc, brace-expansion ([#114](https://github.com/BPCE/apiora-studio/issues/114)) ([ddcf369](https://github.com/BPCE/apiora-studio/commit/ddcf369fe0fab765857f01b150c457cd5070acf8))
* **deps:** pin Dependabot alerts to patched releases ([#151](https://github.com/BPCE/apiora-studio/issues/151)) ([14a366d](https://github.com/BPCE/apiora-studio/commit/14a366d9e03f68985e18c8a45f77e7550a1c5272))
* **deps:** resolve Dependabot security alerts ([#186](https://github.com/BPCE/apiora-studio/issues/186)) ([effae7d](https://github.com/BPCE/apiora-studio/commit/effae7dfa671c0ff65e101fe0f9fa1fad7ddedad))
* **e2e:** restore backend and frontend suites after linter contract ([#156](https://github.com/BPCE/apiora-studio/issues/156)) ([587985f](https://github.com/BPCE/apiora-studio/commit/587985f745a10d7dc540e1c84e3d81bd3851a1d2))
* **endpoints:** map Errors Model to imported error schemaRef ([#100](https://github.com/BPCE/apiora-studio/issues/100)) ([3481677](https://github.com/BPCE/apiora-studio/commit/3481677656ca8b83e3aeea43e50d5fd4706df65a))
* **endpoints:** replace window.confirm with shared confirm dialog ([#122](https://github.com/BPCE/apiora-studio/issues/122)) ([18feaa7](https://github.com/BPCE/apiora-studio/commit/18feaa752e19f939c420c3c380ed67a8bcceb926))
* **frontend:** include oas-check and oas-diff in the Docker image build ([#25](https://github.com/BPCE/apiora-studio/issues/25)) ([e7df0be](https://github.com/BPCE/apiora-studio/commit/e7df0be89a622b2b52eaace5437c1a408bfd15d3))
* **frontend:** polyfill localStorage for Vitest under Node 24 ([#41](https://github.com/BPCE/apiora-studio/issues/41)) ([17e057d](https://github.com/BPCE/apiora-studio/commit/17e057d7cf17acc02bca72cdf26260ebf3aaf6de))
* **guidelines:** drop panel pagination and scroll open topics to top ([#111](https://github.com/BPCE/apiora-studio/issues/111)) ([383b0d1](https://github.com/BPCE/apiora-studio/commit/383b0d1cb6e0e553693901c28d76a5f9139365a1))
* **guidelines:** render HTML tags safely and return to list after delete ([#98](https://github.com/BPCE/apiora-studio/issues/98)) ([24d342f](https://github.com/BPCE/apiora-studio/commit/24d342f6ac640327601d870c6a4f4c6cf67ed8a5))
* **lint:** bound Spectral concurrency and add k6 load harness ([#137](https://github.com/BPCE/apiora-studio/issues/137)) ([369e405](https://github.com/BPCE/apiora-studio/commit/369e405a1227db17af5940fbcf9ddf07bef3ff94))
* **linter:** align local dev, heartbeats, and pending studio diagnostics ([#147](https://github.com/BPCE/apiora-studio/issues/147)) ([9cb9395](https://github.com/BPCE/apiora-studio/commit/9cb9395ccfee037fc7fa34289828277443b7db4f))
* **linter:** support Spectral upgrades and restore YAML diagnostic navigation ([#245](https://github.com/BPCE/apiora-studio/issues/245)) ([745b8ae](https://github.com/BPCE/apiora-studio/commit/745b8ae41662f5b7ab02965f0ed60758ecc78925))
* **modeling:** restore consistent array editing and inline type selection ([#180](https://github.com/BPCE/apiora-studio/issues/180)) ([f1791c8](https://github.com/BPCE/apiora-studio/commit/f1791c8f2e3198b28232713ecfae56c022f60e59))
* **modeling:** restore imported schemas, array trees, and Enter submit ([#16](https://github.com/BPCE/apiora-studio/issues/16)) ([8dd31f0](https://github.com/BPCE/apiora-studio/commit/8dd31f05e5b2c33b3cc57aa5c79dbee0bee04b51))
* **oas-check:** keep large-spec Spectral checks responsive ([#130](https://github.com/BPCE/apiora-studio/issues/130)) ([2325dfa](https://github.com/BPCE/apiora-studio/commit/2325dfaec5c311406e63395daccf7009e83d0e01))
* **oas-check:** reject oversized specs and harden large-check UX ([#132](https://github.com/BPCE/apiora-studio/issues/132)) ([5192216](https://github.com/BPCE/apiora-studio/commit/51922162ab12a73746e181b2262094a477d3dd2e))
* **projects:** show OAS plus the exact YAML spec version on cards ([#79](https://github.com/BPCE/apiora-studio/issues/79)) ([9fbe515](https://github.com/BPCE/apiora-studio/commit/9fbe5153097fd7a47b5070d12764cddcb4bf0d27))
* **projects:** unique identity is name, spec version, and document version ([#67](https://github.com/BPCE/apiora-studio/issues/67)) ([11983de](https://github.com/BPCE/apiora-studio/commit/11983de4161a3c7fa2bd813a052fb4d6a41c34a7))
* **projects:** validation, lint resilience, and metadata sync ([#54](https://github.com/BPCE/apiora-studio/issues/54)) ([96f3170](https://github.com/BPCE/apiora-studio/commit/96f3170ae1c69223fb5a3aa7a84c4c859d1785d6))
* **rulesets:** harden Git import lifecycle ([#59](https://github.com/BPCE/apiora-studio/issues/59)) ([9556676](https://github.com/BPCE/apiora-studio/commit/9556676dca0360e8aaea44b6c172e038ac2befbc))
* **rulesets:** migrate legacy platform default on preset seed ([#128](https://github.com/BPCE/apiora-studio/issues/128)) ([1144296](https://github.com/BPCE/apiora-studio/commit/11442965dfb51cd5ad3511bf5c80fb39ad5a46e3))
* **security:** persist operation-level requirements and clean up incompatible authentication properties ([#219](https://github.com/BPCE/apiora-studio/issues/219)) ([b4ac17a](https://github.com/BPCE/apiora-studio/commit/b4ac17ae3103b3364b2037c2d5b9daf23d234068))
* **security:** update Node and nginx production runtimes ([#167](https://github.com/BPCE/apiora-studio/issues/167)) ([f800d49](https://github.com/BPCE/apiora-studio/commit/f800d49241d8f2d6e1e086a6e480ec2e88f83aeb))
* **security:** update vulnerable dependencies and container runtimes ([95521d2](https://github.com/BPCE/apiora-studio/commit/95521d20a1ea59ca73dc1919de2d728a86b36027))
* **studio:** drop resume banner and editor cache when a project is de… ([#65](https://github.com/BPCE/apiora-studio/issues/65)) ([f964965](https://github.com/BPCE/apiora-studio/commit/f964965291b698b962cbe8d679969bfb7e6ce4c0))
* **studio:** empty Info sync, Paths slash, endpoint HTTP codes, and hub polish ([#83](https://github.com/BPCE/apiora-studio/issues/83)) ([654a028](https://github.com/BPCE/apiora-studio/commit/654a028e08be8477a87e7ecda24ee6bfecce2517))
* **studio:** keep form, YAML, and Swagger on one session document. ([#63](https://github.com/BPCE/apiora-studio/issues/63)) ([55ad8ea](https://github.com/BPCE/apiora-studio/commit/55ad8ea9ad6210617260f9cc5d794b8c2c9a48e1))
* **studio:** keep path params in sync with path templates ([#69](https://github.com/BPCE/apiora-studio/issues/69)) ([c6d178e](https://github.com/BPCE/apiora-studio/commit/c6d178e00a273c9690b475eecf2985643a1e4f9b))
* **studio:** modeling Enter, split layout, and endpoints list UX ([#71](https://github.com/BPCE/apiora-studio/issues/71)) ([cc013d9](https://github.com/BPCE/apiora-studio/commit/cc013d96434b5e612d68313f210854f024390d3b))
* **studio:** modeling leftovers, Paths add-row, and endpoint tags ([#61](https://github.com/BPCE/apiora-studio/issues/61)) ([cc5f79b](https://github.com/BPCE/apiora-studio/commit/cc5f79be866acd0d8ee3ebe98a9571ca794c1ea9))
* **studio:** per-error models, admin password entry, hide AI Assistant ([#116](https://github.com/BPCE/apiora-studio/issues/116)) ([774bab1](https://github.com/BPCE/apiora-studio/commit/774bab10032726c7aad4fec05daa9d1f56a3dc46))
* **studio:** persist form clears, last-row deletes, and empty Info fields ([#81](https://github.com/BPCE/apiora-studio/issues/81)) ([7f22654](https://github.com/BPCE/apiora-studio/commit/7f22654d3e2c75ba8c6dee9ea420f09533297e12))
* **studio:** reject oversized OpenAPI imports ([#134](https://github.com/BPCE/apiora-studio/issues/134)) ([4f7860a](https://github.com/BPCE/apiora-studio/commit/4f7860a366e8aa2cc7ac88a8a77b5e5d1350d16b))
* **studio:** replace Swagger defer flash with spinners ([#126](https://github.com/BPCE/apiora-studio/issues/126)) ([85efa2c](https://github.com/BPCE/apiora-studio/commit/85efa2c9f00b10c09b7efaa735aeda8d93a6d6c5))
* **ui:** clear apiora-textarea when the form resets ([#96](https://github.com/BPCE/apiora-studio/issues/96)) ([c4d5a76](https://github.com/BPCE/apiora-studio/commit/c4d5a764a349eb89b776a5c8a49966e49a28c647))
* **yaml:** consolidate parsing and resolve diagnostics from AST ([#209](https://github.com/BPCE/apiora-studio/issues/209)) ([e37f730](https://github.com/BPCE/apiora-studio/commit/e37f730256b6abddf8936b08c233d606b21c4739))
* **yaml:** preserve contract round trips at the 20,000-line limit ([#232](https://github.com/BPCE/apiora-studio/issues/232)) ([a023f1c](https://github.com/BPCE/apiora-studio/commit/a023f1c9270aa937032b60355251e6c228b8e431))


### Continuous Integration

* **security:** add temporary OpenSSL image exceptions ([#173](https://github.com/BPCE/apiora-studio/issues/173)) ([150fb50](https://github.com/BPCE/apiora-studio/commit/150fb50b749bbda2d97245329270ca12baee03c1))

## [0.35.4](https://github.com/BPCE/apiora-studio/compare/v0.35.3...v0.35.4) (2026-12-17)


### Bug Fixes

* **linter:** support Spectral upgrades and restore YAML diagnostic navigation ([#245](https://github.com/BPCE/apiora-studio/issues/245)) ([745b8ae](https://github.com/BPCE/apiora-studio/commit/745b8ae41662f5b7ab02965f0ed60758ecc78925))

## [0.35.3](https://github.com/BPCE/apiora-studio/compare/v0.35.2...v0.35.3) (2026-12-16)


### Bug Fixes

* **yaml:** preserve contract round trips at the 20,000-line limit ([#232](https://github.com/BPCE/apiora-studio/issues/232)) ([a023f1c](https://github.com/BPCE/apiora-studio/commit/a023f1c9270aa937032b60355251e6c228b8e431))

## [0.35.2](https://github.com/BPCE/apiora-studio/compare/v0.35.1...v0.35.2) (2026-12-15)


### Bug Fixes

* **security:** persist operation-level requirements and clean up incompatible authentication properties ([#219](https://github.com/BPCE/apiora-studio/issues/219)) ([b4ac17a](https://github.com/BPCE/apiora-studio/commit/b4ac17ae3103b3364b2037c2d5b9daf23d234068))

## [0.35.1](https://github.com/BPCE/apiora-studio/compare/v0.35.0...v0.35.1) (2026-12-15)


### Bug Fixes

* **yaml:** consolidate parsing and resolve diagnostics from AST ([#209](https://github.com/BPCE/apiora-studio/issues/209)) ([e37f730](https://github.com/BPCE/apiora-studio/commit/e37f730256b6abddf8936b08c233d606b21c4739))

## [0.35.0](https://github.com/BPCE/apiora-studio/compare/v0.34.1...v0.35.0) (2026-12-14)


### Features

* **ci:** publish the docs image with releases ([#188](https://github.com/BPCE/apiora-studio/issues/188)) ([0bb3164](https://github.com/BPCE/apiora-studio/commit/0bb31640592975b004a93eb480609fe3babcc3d9))

## [0.34.1](https://github.com/BPCE/apiora-studio/compare/v0.34.0...v0.34.1) (2026-12-14)


### Bug Fixes

* **deps:** resolve Dependabot security alerts ([#186](https://github.com/BPCE/apiora-studio/issues/186)) ([effae7d](https://github.com/BPCE/apiora-studio/commit/effae7dfa671c0ff65e101fe0f9fa1fad7ddedad))

## [0.34.0](https://github.com/BPCE/apiora-studio/compare/v0.33.0...v0.34.0) (2026-12-14)


### Features

* **studio:** align versions, sort Modeling lists and package docs ([#184](https://github.com/BPCE/apiora-studio/issues/184)) ([07fdfa0](https://github.com/BPCE/apiora-studio/commit/07fdfa04999c4a75d13280219bf5565334fb4dd6))

## [0.33.0](https://github.com/BPCE/apiora-studio/compare/v0.32.1...v0.33.0) (2026-12-09)


### Features

* **studio:** add Paths reordering, schema compatibility and shared lint status ([#182](https://github.com/BPCE/apiora-studio/issues/182)) ([6e484f2](https://github.com/BPCE/apiora-studio/commit/6e484f2d17076fd65d44a0507e55e5a1fe994265))

## [0.32.1](https://github.com/BPCE/apiora-studio/compare/v0.32.0...v0.32.1) (2026-12-09)


### Bug Fixes

* **modeling:** restore consistent array editing and inline type selection ([#180](https://github.com/BPCE/apiora-studio/issues/180)) ([f1791c8](https://github.com/BPCE/apiora-studio/commit/f1791c8f2e3198b28232713ecfae56c022f60e59))

## [0.32.0](https://github.com/BPCE/apiora-studio/compare/v0.31.0...v0.32.0) (2026-12-07)


### Features

* **modeling:** preserve contract integrity and improve editing workflows ([#178](https://github.com/BPCE/apiora-studio/issues/178)) ([83ba0f5](https://github.com/BPCE/apiora-studio/commit/83ba0f548a7b32471b2cbcae4de246a984c339ac))

## [0.31.0](https://github.com/BPCE/apiora-studio/compare/v0.30.0...v0.31.0) (2026-12-04)


### Features

* **frontend:** standardize contract export filenames ([#176](https://github.com/BPCE/apiora-studio/issues/176)) ([acac9fb](https://github.com/BPCE/apiora-studio/commit/acac9fbc96255d01510a8764342330d6bea2790b))

## [0.30.0](https://github.com/BPCE/apiora-studio/compare/v0.29.1...v0.30.0) (2026-11-25)


### Continuous Integration

* Publish the standalone linter image to GHCR alongside the backend and frontend.
* **security:** add temporary OpenSSL image exceptions ([#173](https://github.com/BPCE/apiora-studio/issues/173)) ([150fb50](https://github.com/BPCE/apiora-studio/commit/150fb50b749bbda2d97245329270ca12baee03c1))

## [0.29.1](https://github.com/BPCE/apiora-studio/compare/v0.29.0...v0.29.1) (2026-11-19)


### Bug Fixes

* **security:** update Node and nginx production runtimes ([#167](https://github.com/BPCE/apiora-studio/issues/167)) ([f800d49](https://github.com/BPCE/apiora-studio/commit/f800d49241d8f2d6e1e086a6e480ec2e88f83aeb))

## [0.29.0](https://github.com/BPCE/apiora-studio/compare/v0.28.1...v0.29.0) (2026-11-17)


### Features

* **lint:** page lint diagnostics and cache summary reads ([#161](https://github.com/BPCE/apiora-studio/issues/161)) ([bd75d22](https://github.com/BPCE/apiora-studio/commit/bd75d22db55be4ffc0c6ae2c50292e058c44dfe7))

## [0.28.1](https://github.com/BPCE/apiora-studio/compare/v0.28.0...v0.28.1) (2026-11-13)


### Bug Fixes

* **e2e:** restore backend and frontend suites after linter contract ([#156](https://github.com/BPCE/apiora-studio/issues/156)) ([587985f](https://github.com/BPCE/apiora-studio/commit/587985f745a10d7dc540e1c84e3d81bd3851a1d2))

## [0.28.0](https://github.com/BPCE/apiora-studio/compare/v0.27.2...v0.28.0) (2026-11-13)


### Features

* **studio:** show linter elapsed time and English run meta ([#154](https://github.com/BPCE/apiora-studio/issues/154)) ([29f081e](https://github.com/BPCE/apiora-studio/commit/29f081ea99e3ef10b84bf13cbb3a19d9f6eb1014))

## [0.27.2](https://github.com/BPCE/apiora-studio/compare/v0.27.1...v0.27.2) (2026-11-13)


### Bug Fixes

* **deps:** pin Dependabot alerts to patched releases ([#151](https://github.com/BPCE/apiora-studio/issues/151)) ([14a366d](https://github.com/BPCE/apiora-studio/commit/14a366d9e03f68985e18c8a45f77e7550a1c5272))

## [0.27.1](https://github.com/BPCE/apiora-studio/compare/v0.27.0...v0.27.1) (2026-11-12)


### Bug Fixes

* **linter:** align local dev, heartbeats, and pending studio diagnostics ([#147](https://github.com/BPCE/apiora-studio/issues/147)) ([9cb9395](https://github.com/BPCE/apiora-studio/commit/9cb9395ccfee037fc7fa34289828277443b7db4f))

## [0.27.0](https://github.com/BPCE/apiora-studio/compare/v0.26.7...v0.27.0) (2026-11-12)


### Features

* **lint:** run Spectral on a durable queue with immutable snapshots ([#145](https://github.com/BPCE/apiora-studio/issues/145)) ([fd27cfe](https://github.com/BPCE/apiora-studio/commit/fd27cfe8d0dd7777633688e65c300e63cf0f14da))

## [0.26.7](https://github.com/BPCE/apiora-studio/compare/v0.26.6...v0.26.7) (2026-10-16)


### Bug Fixes

* **security:** update vulnerable dependencies and container runtimes ([95521d2](https://github.com/BPCE/apiora-studio/commit/95521d20a1ea59ca73dc1919de2d728a86b36027))

## [0.26.6](https://github.com/BPCE/apiora-studio/compare/v0.26.5...v0.26.6) (2026-10-15)


### Bug Fixes

* **lint:** bound Spectral concurrency and add k6 load harness ([#137](https://github.com/BPCE/apiora-studio/issues/137)) ([369e405](https://github.com/BPCE/apiora-studio/commit/369e405a1227db17af5940fbcf9ddf07bef3ff94))

## [0.26.5](https://github.com/BPCE/apiora-studio/compare/v0.26.4...v0.26.5) (2026-10-13)


### Bug Fixes

* **studio:** reject oversized OpenAPI imports ([#134](https://github.com/BPCE/apiora-studio/issues/134)) ([4f7860a](https://github.com/BPCE/apiora-studio/commit/4f7860a366e8aa2cc7ac88a8a77b5e5d1350d16b))

## [0.26.4](https://github.com/BPCE/apiora-studio/compare/v0.26.3...v0.26.4) (2026-10-12)


### Bug Fixes

* **oas-check:** reject oversized specs and harden large-check UX ([#132](https://github.com/BPCE/apiora-studio/issues/132)) ([5192216](https://github.com/BPCE/apiora-studio/commit/51922162ab12a73746e181b2262094a477d3dd2e))

## [0.26.3](https://github.com/BPCE/apiora-studio/compare/v0.26.2...v0.26.3) (2026-10-09)


### Bug Fixes

* **oas-check:** keep large-spec Spectral checks responsive ([#130](https://github.com/BPCE/apiora-studio/issues/130)) ([2325dfa](https://github.com/BPCE/apiora-studio/commit/2325dfaec5c311406e63395daccf7009e83d0e01))

## [0.26.2](https://github.com/BPCE/apiora-studio/compare/v0.26.1...v0.26.2) (2026-10-09)


### Bug Fixes

* **rulesets:** migrate legacy platform default on preset seed ([#128](https://github.com/BPCE/apiora-studio/issues/128)) ([1144296](https://github.com/BPCE/apiora-studio/commit/11442965dfb51cd5ad3511bf5c80fb39ad5a46e3))

## [0.26.1](https://github.com/BPCE/apiora-studio/compare/v0.26.0...v0.26.1) (2026-10-09)


### Bug Fixes

* **studio:** replace Swagger defer flash with spinners ([#126](https://github.com/BPCE/apiora-studio/issues/126)) ([85efa2c](https://github.com/BPCE/apiora-studio/commit/85efa2c9f00b10c09b7efaa735aeda8d93a6d6c5))

## [0.26.0](https://github.com/BPCE/apiora-studio/compare/v0.25.1...v0.26.0) (2026-10-08)


### Features

* **guidelines:** add search with autocomplete in project panel ([#124](https://github.com/BPCE/apiora-studio/issues/124)) ([813cfa4](https://github.com/BPCE/apiora-studio/commit/813cfa43715a735fb4176355b1098d163181c229))

## [0.25.1](https://github.com/BPCE/apiora-studio/compare/v0.25.0...v0.25.1) (2026-10-08)


### Bug Fixes

* **endpoints:** replace window.confirm with shared confirm dialog ([#122](https://github.com/BPCE/apiora-studio/issues/122)) ([18feaa7](https://github.com/BPCE/apiora-studio/commit/18feaa752e19f939c420c3c380ed67a8bcceb926))

## [0.25.0](https://github.com/BPCE/apiora-studio/compare/v0.24.3...v0.25.0) (2026-10-08)


### Features

* **rulesets:** seed three BPCE platform presets from one repo ([#119](https://github.com/BPCE/apiora-studio/issues/119)) ([0330ef4](https://github.com/BPCE/apiora-studio/commit/0330ef41ac1dddf5ef342623d31eed8fd080724b))

## [0.24.3](https://github.com/BPCE/apiora-studio/compare/v0.24.2...v0.24.3) (2026-10-06)


### Bug Fixes

* **studio:** per-error models, admin password entry, hide AI Assistant ([#116](https://github.com/BPCE/apiora-studio/issues/116)) ([774bab1](https://github.com/BPCE/apiora-studio/commit/774bab10032726c7aad4fec05daa9d1f56a3dc46))

## [0.24.2](https://github.com/BPCE/apiora-studio/compare/v0.24.1...v0.24.2) (2026-10-02)


### Bug Fixes

* **deps:** patch Dependabot alerts for Angular, grpc, brace-expansion ([#114](https://github.com/BPCE/apiora-studio/issues/114)) ([ddcf369](https://github.com/BPCE/apiora-studio/commit/ddcf369fe0fab765857f01b150c457cd5070acf8))

## [0.24.1](https://github.com/BPCE/apiora-studio/compare/v0.24.0...v0.24.1) (2026-09-30)


### Bug Fixes

* **guidelines:** drop panel pagination and scroll open topics to top ([#111](https://github.com/BPCE/apiora-studio/issues/111)) ([383b0d1](https://github.com/BPCE/apiora-studio/commit/383b0d1cb6e0e553693901c28d76a5f9139365a1))

## [0.24.0](https://github.com/BPCE/apiora-studio/compare/v0.23.0...v0.24.0) (2026-09-30)


### Features

* **oas-check:** align OAS Check with journey Spectral catalogue ([#109](https://github.com/BPCE/apiora-studio/issues/109)) ([ec8e256](https://github.com/BPCE/apiora-studio/commit/ec8e2569ef9f2c42c4e8f703f952fceb55d87670))

## [0.23.0](https://github.com/BPCE/apiora-studio/compare/v0.22.0...v0.23.0) (2026-09-30)


### Features

* **endpoints:** pick error model and show format in schema tree ([#105](https://github.com/BPCE/apiora-studio/issues/105)) ([572be95](https://github.com/BPCE/apiora-studio/commit/572be95f6f634f489c19e333760720a39f329dbd))

## [0.22.0](https://github.com/BPCE/apiora-studio/compare/v0.21.3...v0.22.0) (2026-09-29)


### Features

* **admin:** import guidelines from markdown and improve list tables ([#102](https://github.com/BPCE/apiora-studio/issues/102)) ([03cea56](https://github.com/BPCE/apiora-studio/commit/03cea5613eb2ded0e557fb6b4954f90499d1cc1f))

## [0.21.3](https://github.com/BPCE/apiora-studio/compare/v0.21.2...v0.21.3) (2026-09-29)


### Bug Fixes

* **endpoints:** map Errors Model to imported error schemaRef ([#100](https://github.com/BPCE/apiora-studio/issues/100)) ([3481677](https://github.com/BPCE/apiora-studio/commit/3481677656ca8b83e3aeea43e50d5fd4706df65a))

## [0.21.2](https://github.com/BPCE/apiora-studio/compare/v0.21.1...v0.21.2) (2026-09-28)


### Bug Fixes

* **guidelines:** render HTML tags safely and return to list after delete ([#98](https://github.com/BPCE/apiora-studio/issues/98)) ([24d342f](https://github.com/BPCE/apiora-studio/commit/24d342f6ac640327601d870c6a4f4c6cf67ed8a5))

## [0.21.1](https://github.com/BPCE/apiora-studio/compare/v0.21.0...v0.21.1) (2026-09-28)


### Bug Fixes

* **ui:** clear apiora-textarea when the form resets ([#96](https://github.com/BPCE/apiora-studio/issues/96)) ([c4d5a76](https://github.com/BPCE/apiora-studio/commit/c4d5a764a349eb89b776a5c8a49966e49a28c647))

## [0.21.0](https://github.com/BPCE/apiora-studio/compare/v0.20.0...v0.21.0) (2026-09-28)


### Features

* **admin:** remove guideline content character limit ([#94](https://github.com/BPCE/apiora-studio/issues/94)) ([f3e61ef](https://github.com/BPCE/apiora-studio/commit/f3e61ef1d393e6c2ba9c73819dcdff6eb3d8a85a))

## [0.20.0](https://github.com/BPCE/apiora-studio/compare/v0.19.0...v0.20.0) (2026-09-28)


### Features

* **studio:** OAS 3.1 create/import and modeling UX polish ([#91](https://github.com/BPCE/apiora-studio/issues/91)) ([7bc4129](https://github.com/BPCE/apiora-studio/commit/7bc41296f92247f0faaf8449ad5b9aa7ccbe5cad))

## [0.19.0](https://github.com/BPCE/apiora-studio/compare/v0.18.0...v0.19.0) (2026-09-24)


### Features

* **studio:** endpoint errors list, API/route tags, and Swagger 2 import ([#89](https://github.com/BPCE/apiora-studio/issues/89)) ([60988ff](https://github.com/BPCE/apiora-studio/commit/60988ff41427ef21dceb0c78b384f7db9742b97d))

## [0.18.0](https://github.com/BPCE/apiora-studio/compare/v0.17.0...v0.18.0) (2026-09-24)


### Features

* **studio:** publish internal info x-extensions from admin ([4256863](https://github.com/BPCE/apiora-studio/commit/42568631b34063f440c63816ecd5e7aaa5df5ba6))

## [0.17.0](https://github.com/BPCE/apiora-studio/compare/v0.16.3...v0.17.0) (2026-09-23)


### Features

* **studio:** docs runtime URL, landing Admin, and projects list UX ([#86](https://github.com/BPCE/apiora-studio/issues/86)) ([5d16c44](https://github.com/BPCE/apiora-studio/commit/5d16c443b6a4d3371d73b82a3eec4db1f29487cd))

## [0.16.3](https://github.com/BPCE/apiora-studio/compare/v0.16.2...v0.16.3) (2026-09-22)


### Bug Fixes

* **studio:** empty Info sync, Paths slash, endpoint HTTP codes, and hub polish ([#83](https://github.com/BPCE/apiora-studio/issues/83)) ([654a028](https://github.com/BPCE/apiora-studio/commit/654a028e08be8477a87e7ecda24ee6bfecce2517))

## [0.16.2](https://github.com/BPCE/apiora-studio/compare/v0.16.1...v0.16.2) (2026-09-21)


### Bug Fixes

* **studio:** persist form clears, last-row deletes, and empty Info fields ([#81](https://github.com/BPCE/apiora-studio/issues/81)) ([7f22654](https://github.com/BPCE/apiora-studio/commit/7f22654d3e2c75ba8c6dee9ea420f09533297e12))

## [0.16.1](https://github.com/BPCE/apiora-studio/compare/v0.16.0...v0.16.1) (2026-09-18)


### Bug Fixes

* **projects:** show OAS plus the exact YAML spec version on cards ([#79](https://github.com/BPCE/apiora-studio/issues/79)) ([9fbe515](https://github.com/BPCE/apiora-studio/commit/9fbe5153097fd7a47b5070d12764cddcb4bf0d27))

## [0.16.0](https://github.com/BPCE/apiora-studio/compare/v0.15.7...v0.16.0) (2026-09-17)


### Features

* **admin:** rework console UI with workspace nav and modals ([#74](https://github.com/BPCE/apiora-studio/issues/74)) ([4437e77](https://github.com/BPCE/apiora-studio/commit/4437e773c5585d0221ee6ed24e1f97118e6b4866))

## [0.15.7](https://github.com/BPCE/apiora-studio/compare/v0.15.6...v0.15.7) (2026-09-17)


### Bug Fixes

* **studio:** modeling Enter, split layout, and endpoints list UX ([#71](https://github.com/BPCE/apiora-studio/issues/71)) ([cc013d9](https://github.com/BPCE/apiora-studio/commit/cc013d96434b5e612d68313f210854f024390d3b))

## [0.15.6](https://github.com/BPCE/apiora-studio/compare/v0.15.5...v0.15.6) (2026-09-16)


### Bug Fixes

* **studio:** keep path params in sync with path templates ([#69](https://github.com/BPCE/apiora-studio/issues/69)) ([c6d178e](https://github.com/BPCE/apiora-studio/commit/c6d178e00a273c9690b475eecf2985643a1e4f9b))

## [0.15.5](https://github.com/BPCE/apiora-studio/compare/v0.15.4...v0.15.5) (2026-09-16)


### Bug Fixes

* **projects:** unique identity is name, spec version, and document version ([#67](https://github.com/BPCE/apiora-studio/issues/67)) ([11983de](https://github.com/BPCE/apiora-studio/commit/11983de4161a3c7fa2bd813a052fb4d6a41c34a7))

## [0.15.4](https://github.com/BPCE/apiora-studio/compare/v0.15.3...v0.15.4) (2026-09-16)


### Bug Fixes

* **studio:** drop resume banner and editor cache when a project is de… ([#65](https://github.com/BPCE/apiora-studio/issues/65)) ([f964965](https://github.com/BPCE/apiora-studio/commit/f964965291b698b962cbe8d679969bfb7e6ce4c0))

## [0.15.3](https://github.com/BPCE/apiora-studio/compare/v0.15.2...v0.15.3) (2026-09-16)


### Bug Fixes

* **studio:** keep form, YAML, and Swagger on one session document. ([#63](https://github.com/BPCE/apiora-studio/issues/63)) ([55ad8ea](https://github.com/BPCE/apiora-studio/commit/55ad8ea9ad6210617260f9cc5d794b8c2c9a48e1))

## [0.15.2](https://github.com/BPCE/apiora-studio/compare/v0.15.1...v0.15.2) (2026-09-15)


### Bug Fixes

* **studio:** modeling leftovers, Paths add-row, and endpoint tags ([#61](https://github.com/BPCE/apiora-studio/issues/61)) ([cc5f79b](https://github.com/BPCE/apiora-studio/commit/cc5f79be866acd0d8ee3ebe98a9571ca794c1ea9))

## [0.15.1](https://github.com/BPCE/apiora-studio/compare/v0.15.0...v0.15.1) (2026-09-08)


### Bug Fixes

* **rulesets:** harden Git import lifecycle ([#59](https://github.com/BPCE/apiora-studio/issues/59)) ([9556676](https://github.com/BPCE/apiora-studio/commit/9556676dca0360e8aaea44b6c172e038ac2befbc))

## [0.15.0](https://github.com/BPCE/apiora-studio/compare/v0.14.1...v0.15.0) (2026-09-04)


### Features

* **rulesets:** support private Git clones with HTTPS token auth ([#56](https://github.com/BPCE/apiora-studio/issues/56)) ([c6e3511](https://github.com/BPCE/apiora-studio/commit/c6e3511645197ff4829a2f5390e83c6ee4a96dce))

## [0.14.1](https://github.com/BPCE/apiora-studio/compare/v0.14.0...v0.14.1) (2026-09-01)


### Bug Fixes

* **projects:** validation, lint resilience, and metadata sync ([#54](https://github.com/BPCE/apiora-studio/issues/54)) ([96f3170](https://github.com/BPCE/apiora-studio/commit/96f3170ae1c69223fb5a3aa7a84c4c859d1785d6))

## [0.14.0](https://github.com/BPCE/apiora-studio/compare/v0.13.0...v0.14.0) (2026-09-01)


### Features

* **rulesets:** git source import, sync, and workspace picker UX ([#51](https://github.com/BPCE/apiora-studio/issues/51)) ([0fd4a9a](https://github.com/BPCE/apiora-studio/commit/0fd4a9ae9c50b912b03158e5357df9c44c2929c5))

## [0.13.0](https://github.com/BPCE/apiora-studio/compare/v0.12.0...v0.13.0) (2026-08-28)


### Features

* **workspace:** pick project Spectral ruleset on Linter page ([#45](https://github.com/BPCE/apiora-studio/issues/45)) ([107d8b1](https://github.com/BPCE/apiora-studio/commit/107d8b12f5568c386413a629e1cca54a134422c3))

## [0.12.0](https://github.com/BPCE/apiora-studio/compare/v0.11.0...v0.12.0) (2026-08-28)


### Features

* **projects:** bind activeRulesetId to Spectral lint ([#44](https://github.com/BPCE/apiora-studio/issues/44)) ([ee05a38](https://github.com/BPCE/apiora-studio/commit/ee05a38be9a0a51436f7418a8bd6af3dcd484017))

## [0.11.0](https://github.com/BPCE/apiora-studio/compare/v0.10.1...v0.11.0) (2026-08-28)


### Features

* **rulesets:** add admin Spectral ruleset catalogue ([#43](https://github.com/BPCE/apiora-studio/issues/43)) ([577b8ad](https://github.com/BPCE/apiora-studio/commit/577b8ad887b31aac181e3bec43a45992d84bf524))

## [0.10.1](https://github.com/BPCE/apiora-studio/compare/v0.10.0...v0.10.1) (2026-08-27)


### Bug Fixes

* **frontend:** polyfill localStorage for Vitest under Node 24 ([#41](https://github.com/BPCE/apiora-studio/issues/41)) ([17e057d](https://github.com/BPCE/apiora-studio/commit/17e057d7cf17acc02bca72cdf26260ebf3aaf6de))

## [0.10.0](https://github.com/BPCE/apiora-studio/compare/v0.9.0...v0.10.0) (2026-08-26)


### Features

* **projects:** add POST /v1/projects/import for YAML/JSON OpenAPI ([#36](https://github.com/BPCE/apiora-studio/issues/36)) ([4f97767](https://github.com/BPCE/apiora-studio/commit/4f97767f8029e8c5ce70d90e59b3ef42cf15c468))

## [0.9.0](https://github.com/BPCE/apiora-studio/compare/v0.8.0...v0.9.0) (2026-08-26)


### Features

* **guidelines:** persist the catalog in PostgreSQL via REST ([#34](https://github.com/BPCE/apiora-studio/issues/34)) ([ef08897](https://github.com/BPCE/apiora-studio/commit/ef08897f54866e2ddc27edd3cb0dadc17c98f489))

## [0.8.0](https://github.com/BPCE/apiora-studio/compare/v0.7.0...v0.8.0) (2026-08-25)


### Features

* **workspace:** open the hub Linter card on a Spectral overview ([#32](https://github.com/BPCE/apiora-studio/issues/32)) ([e54d4e1](https://github.com/BPCE/apiora-studio/commit/e54d4e1a0ea585804528dd6e9d4e3bb6c2288690))

## [0.7.0](https://github.com/BPCE/apiora-studio/compare/v0.6.0...v0.7.0) (2026-08-25)


### Features

* **workspace:** start guidelines empty and polish the hub reader ([#29](https://github.com/BPCE/apiora-studio/issues/29)) ([6d7f3cb](https://github.com/BPCE/apiora-studio/commit/6d7f3cb3ccb2dbdfad569ddaba67ebb02cbb4fd3))

## [0.6.0](https://github.com/BPCE/apiora-studio/compare/v0.5.1...v0.6.0) (2026-08-24)


### Features

* **admin:** add markdown guidelines CRUD and move version badges to nav ([#24](https://github.com/BPCE/apiora-studio/issues/24)) ([4c1bd62](https://github.com/BPCE/apiora-studio/commit/4c1bd62d1d06a8536a9430f27866b921ac668859))
* **workspace:** show admin-published guidelines in the hub ([#28](https://github.com/BPCE/apiora-studio/issues/28)) ([bb5faf3](https://github.com/BPCE/apiora-studio/commit/bb5faf3110655c23e372be85016899d7fd461e68))

## [0.5.1](https://github.com/BPCE/apiora-studio/compare/v0.5.0...v0.5.1) (2026-08-24)


### Bug Fixes

* **frontend:** include oas-check and oas-diff in the Docker image build ([#25](https://github.com/BPCE/apiora-studio/issues/25)) ([e7df0be](https://github.com/BPCE/apiora-studio/commit/e7df0be89a622b2b52eaace5437c1a408bfd15d3))

## [0.5.0](https://github.com/BPCE/apiora-studio/compare/v0.4.0...v0.5.0) (2026-08-24)


### Features

* **oas-tools:** add Diff, Check, and Edit workspace tools ([#22](https://github.com/BPCE/apiora-studio/issues/22)) ([9b0f0bb](https://github.com/BPCE/apiora-studio/commit/9b0f0bbd4c8e96f7576a49f2c1b118408f191974))

## [0.4.0](https://github.com/BPCE/apiora-studio/compare/v0.3.0...v0.4.0) (2026-08-20)


### Features

* **workspace:** reload the hub after switching workspace ([#20](https://github.com/BPCE/apiora-studio/issues/20)) ([e8080b3](https://github.com/BPCE/apiora-studio/commit/e8080b34e851947d8d28583891e7e43589e04680))

## [0.3.0](https://github.com/BPCE/apiora-studio/compare/v0.2.4...v0.3.0) (2026-08-20)


### Features

* **spec:** round-trip Swagger 2.0 without upgrading to OpenAPI 3 ([#18](https://github.com/BPCE/apiora-studio/issues/18)) ([719b557](https://github.com/BPCE/apiora-studio/commit/719b557c80445312e746c54488fc6ff29ad83776))

## [0.2.4](https://github.com/BPCE/apiora-studio/compare/v0.2.3...v0.2.4) (2026-08-18)


### Bug Fixes

* **modeling:** restore imported schemas, array trees, and Enter submit ([#16](https://github.com/BPCE/apiora-studio/issues/16)) ([8dd31f0](https://github.com/BPCE/apiora-studio/commit/8dd31f05e5b2c33b3cc57aa5c79dbee0bee04b51))

## [0.2.3](https://github.com/BPCE/apiora-studio/compare/v0.2.2...v0.2.3) (2026-08-13)


### Bug Fixes

* **backend:** format health version ApiOkResponse for prettier ([#14](https://github.com/BPCE/apiora-studio/issues/14)) ([2dc408f](https://github.com/BPCE/apiora-studio/commit/2dc408f9544d5b434913e79787d3c13aa8427ae1))

## [0.2.2](https://github.com/BPCE/apiora-studio/compare/v0.2.1...v0.2.2) (2026-08-10)


### Bug Fixes

* **ci:** allow draft release visibility when tagging images ([#9](https://github.com/BPCE/apiora-studio/issues/9)) ([b498b2d](https://github.com/BPCE/apiora-studio/commit/b498b2d51e13fc8edc435e22e1222f6df4405968))

## [0.2.1](https://github.com/BPCE/apiora-studio/compare/v0.2.0...v0.2.1) (2026-08-10)


### Bug Fixes

* **ci:** skip artifact attestations until the repo is public ([#7](https://github.com/BPCE/apiora-studio/issues/7)) ([3798dd9](https://github.com/BPCE/apiora-studio/commit/3798dd98856f6f3a6f9852c01c1aad65a758e5f0))

## [0.2.0](https://github.com/BPCE/apiora-studio/compare/v0.1.0...v0.2.0) (2026-08-10)


### Features

* **ci:** add monorepo quality and release automation ([#4](https://github.com/BPCE/apiora-studio/issues/4)) ([9528ff2](https://github.com/BPCE/apiora-studio/commit/9528ff2356d1d33f00bfa974dd41bfbef25cbb03))

## 0.1.0 (2026-08-10)


### Features

* **ci:** add monorepo quality and release automation ([#4](https://github.com/BPCE/apiora-studio/issues/4)) ([9528ff2](https://github.com/BPCE/apiora-studio/commit/9528ff2356d1d33f00bfa974dd41bfbef25cbb03))
