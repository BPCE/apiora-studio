# Audit technique du lint Apiora Studio

Date : 16 octobre 2026. Dépôt : `apiora-studio`. Révision locale auditée : `3ace7fb8b8041a16f5ef0522eb846830663203cd`.

## Périmètre et conventions

Apiora Studio est un éditeur collaboratif de contrats OpenAPI. Le YAML est sauvegardé, puis analysé en arrière-plan par Spectral. Cet audit examine les causes possibles de divergences de diagnostics entre environnements et l'extraction envisagée vers `apps/linter`.

Analyse statique en lecture seule des sources, des artefacts locaux `dist`, des rulesets disponibles et de certaines dépendances installées. Aucun build, test, import Git ni accès aux déploiements exécuté. Aucun code modifié, aucun commit ni push. Les tests proposés ne sont pas des tests réalisés. Aucune mesure de performance n'est revendiquée. Le seul fichier produit est ce rapport.

Chemins relatifs à la racine du dépôt ; intervalles de lignes inclusifs. Les artefacts `dist` et caches décrits sont ceux observés localement : ils ne prouvent pas l'état des déploiements.

**CONFIRMÉ** : mécanisme établi par lecture du code ou des artefacts, sans preuve de son implication dans l'incident. **SUSPECTÉ** : mécanisme plausible dont la manifestation doit être reproduite. **NON VÉRIFIÉ** : données d'exécution ou d'environnement manquantes.

**P0** : préalable bloquant à l'investigation/migration ; aucun incident P0 démontré. **P1** : intégrité, fraîcheur ou reproductibilité des diagnostics. **P2** : robustesse ou cas conditionnel.

## 1. Synthèse exécutive

| Criticité | Constat | Statut | ID |
|---|---|---|---|
| P1 | Les sources créent un worker par analyse ; les exports `dist` locaux contiennent un pool persistant absent des sources | CONFIRMÉ localement | A01 |
| P1 | Une branche Git peut conserver indéfiniment un ancien commit en cache | CONFIRMÉ | A02 |
| P1 | Les copies catalogue des presets ne suivent pas les changements de contenu du cache, y compris Needs | CONFIRMÉ | A03 |
| P1 | Un résultat ancien peut remplacer le pending d'une sauvegarde récente ; aucune révision contrôlée | CONFIRMÉ | A04 |
| P1 | Contrat et bundles lus par chemins mutables, sans coordination avec les écritures | CONFIRMÉ pour la garantie absente | A05/A06 |
| P1 | Scheduler volatile et local au processus, sans reprise durable ni exclusion inter-réplicas | CONFIRMÉ | A07 |
| P1 conditionnel | Cache d'instance par chemin et empreinte `dist` ignorant les imports JS transitifs | CONFIRMÉ, portée dépendante du runner | A08/A09 |
| P1 | Synchroniser le contenu d'un ruleset ne relance pas ses consommateurs | CONFIRMÉ | A10 |
| P2 | URI source perdue ; exception de règle transformée en diagnostics sans statut dégradé | CONFIRMÉ pour le mécanisme | A11/A12 |
| P1 conditionnel | Ressources externes, versions déployées et fonctions impures restent à départager | NON VÉRIFIÉ / SUSPECTÉ | H01–H03 |

Un SHA applicatif identique ne suffit pas : il faut établir l'identité de l'exécutable chargé, des octets OpenAPI analysés et du bundle effectif de règles.

## 2. Architecture actuelle constatée

### 2.1 Flux exact issu des sources

```text
Angular : modifications de la session YAML
 → debounce 600 ms, comparaison du dernier YAML persisté
 → file locale concatMap
 → PUT /projects/:projectId/spec
NestJS : SaveProjectSpecUseCase.execute
 → validation YAML
 → écriture du contrat sur filesystem local
 → synchronisation des métadonnées PostgreSQL
 → ProjectLintAdapter.markPending
 → ProjectLintSchedulerService.schedule
Scheduler : debounce 1 500 ms
 → pending par projet ; maximum 2 analyses actives
 → exclusion d'un projet déjà running dans cette instance
 → RunProjectLintUseCase.execute
 → sélection catalogue active / défaut plateforme / repli environnement
 → SpectralRunnerAdapter.lintFile
Worker : nouveau worker_threads.Worker par appel dans les sources
 → lecture du fichier OpenAPI
 → bundleAndLoadRuleset puis Spectral.run(content)
 → mapping des diagnostics
 → message inline ou fichier temporaire au-delà de 2 000 diagnostics
NestJS : filtre Studio
 → upsert PostgreSQL project_lint_state
Angular : GET /projects/:projectId/lint par polling
 → arrêt dès que lintedAt est renseigné
 → affichage et badge
```

Ces seuils sont des constantes du code, pas des mesures. La file frontend ne coordonne pas plusieurs utilisateurs. Le scheduler sérialise localement un projet mais n'empêche pas la publication d'une analyse devenue obsolète.

### 2.2 Sauvegarde, sélection, exécution

`createProjectSpecPersistHost` déduplique le contenu et rafraîchit panneau/badge après sauvegarde. `SaveProjectSpecUseCase.execute` écrit le YAML avant métadonnées, pending et programmation : aucune transaction commune entre filesystem, PostgreSQL et mémoire du scheduler.

Création/import et changement d'`activeRulesetId` sont aussi des déclenchements. `UpdateProjectUseCase.execute` programme le lint lorsque cette sélection change ; la synchronisation du contenu sous le même ruleset n'utilise pas cette branche.

`RunProjectLintUseCase` vérifie l'existence du contrat, construit un chemin absolu et résout la ligne catalogue active ou le défaut plateforme. Si aucune ligne n'est trouvée, il utilise le défaut d'environnement. Le job ne porte ni snapshot, ni révision, ni version de règles.

`SpectralRunnerAdapter.lintFile` passe `attachPositions: false`, puis filtre les résultats. Cette option évite l'enrichissement supplémentaire par `attachYamlPositions`, sans nécessairement supprimer les positions Spectral déjà mappées. `lintContent` enrichit par défaut ; au-delà de 256 000 caractères et sans enrichissement, il passe par un fichier temporaire.

### 2.3 Publication et frontend

L'upsert remplace le dernier résultat par `projectId`, sans condition de fraîcheur. `markPending` stocke date epoch, diagnostics vides et ruleset nul ; le mapper HTTP transforme cette date en `lintedAt: null`. Le GET lit le cache PostgreSQL et ne recalcule pas.

Studio masque les diagnostics génériques `info`/`hint`, en conservant ceux préfixés `apiora-`. La politique est appliquée à la sortie du runner et à la lecture de base. Le panneau conserve volontairement d'anciens diagnostics pendant pending. Sa génération de polling protège des anciennes boucles frontend, pas des résultats backend obsolètes. Le polling s'arrête sur une date renseignée et prévoit environ trois minutes d'attente.

### 2.4 Variante locale compilée : distinction impérative

Les exports du package visent `dist/index.js` et `dist/index.cjs`. Les deux artefacts locaux contiennent un pool maison `worker_threads`, persistant par défaut, configurable en taille, queue, timeout et recyclage. Ce n'est pas Piscina. Chaque worker conserve des `Ruleset` par clé de version mais crée un nouveau `Spectral` par tâche.

Cette implémentation n'existe pas dans les sources actuelles correspondantes. Les artefacts ne sont pas suivis par Git. Le Dockerfile observé reconstruit le package : une construction complète par ce chemin doit produire le comportement des sources. L'exécutable des deux environnements reste NON VÉRIFIÉ.

## 3. Cartographie du code

| Chemin | Classe/fonction | Lignes | Rôle |
|---|---|---|---|
| `apps/frontend/src/app/features/projects/utils/project-spec-persist.host.ts` | `createProjectSpecPersistHost`, `bindAutosave` | 27–29, 68–115, 129–150 | Autosave et refresh |
| `apps/frontend/src/app/features/projects/utils/project-spec-save.queue.ts` | `createSerialPersist` | 9–46 | File locale de PUT |
| `apps/frontend/src/app/features/projects/services/projects.service.ts` | `saveSpec`, `getLint` | 60–69 | Appels HTTP |
| `apps/backend/src/modules/project/api/controllers/project.controller.ts` | `putSpec` | 253–266 | Entrée NestJS |
| `apps/backend/src/modules/project/domain/use-cases/save-project-spec.use-case.ts` | `SaveProjectSpecUseCase.execute` | 38–81 | Validation, stockage, pending, schedule |
| `apps/backend/src/modules/project/domain/use-cases/update-project.use-case.ts` | `UpdateProjectUseCase.execute` | 66–79 | Titre et sélection de règles |
| `apps/backend/src/modules/project/domain/services/project-lint-scheduler.service.ts` | `schedule`, `pump`, `takeNextIdlePending`, `executeLint` | 8–61, 64–119 | Ordonnancement mémoire |
| `apps/backend/src/modules/project/domain/use-cases/run-project-lint.use-case.ts` | `execute`, `resolveRuleset` | 42–80, 83–110 | Sélection et publication |
| `apps/backend/src/infrastructure/lint/spectral-runner.adapter.ts` | `lintFile`, `lintContent`, `runLint` | 24–98 | Adaptateur moteur |
| `apps/backend/src/shared/ports/spectral-runner.port.ts` | `SpectralRunnerPort` | 3–33 | Port d'exécution |
| `packages/oas-spectral/src/lint-openapi-off-thread.ts` | `runWorkerJob`, wrappers, `isWorkerUnavailable` | 45–95, 100–135 | Worker ponctuel et repli |
| `packages/oas-spectral/src/lint-openapi-worker.ts` | `run`, `postDiagnostics` | 15–59 | Protocole worker |
| `packages/oas-spectral/src/lint-openapi.ts` | `getSpectral`, `lintOpenApiContent`, `lintOpenApiFile`, reset | 21–75 | Cache et moteur |
| `packages/oas-spectral/src/resolve-ruleset.ts` | `resolveFileRuleset`, `resolveRuleset` | 11–33 | Bundling |
| `packages/oas-spectral/src/ruleset-ref-key.ts` | `rulesetRefKey` | 3–9 | Clé par chemin |
| `packages/oas-spectral/src/ensure-default-ruleset-cache.ts` | `isCacheValid`, `gitCloneRepo`, `writeOverlay`, `ensureDefaultRulesetCache` | 69–134, 151–169, 177–239 | Cache Git et overlay |
| `apps/backend/src/infrastructure/lint/ruleset-cache.service.ts` | `RulesetCacheService.ensureReady` | 22–83 | Initialisation cache |
| `apps/backend/src/modules/ruleset/domain/services/seed-platform-default-ruleset.service.ts` | `refreshPresetBundle`, `bundleIsMissing`, `seedSingleFileOverride`, `writePresetBundle` | 121–233 | Copies catalogue |
| `apps/backend/src/modules/ruleset/domain/helpers/import-ruleset-from-source.ts` | résolution entrée, import et remplacement | 45–71, 153–210, 315–369, 378–451 | Import Git complet |
| `packages/oas-spectral/src/git-clone-shallow.ts` | `gitCloneShallow` | 82–112 | Clone et SHA |
| `apps/backend/src/modules/ruleset/domain/helpers/ruleset-operation-lock.ts` | `withRulesetOperationLock` | 1–33 | Verrou local |
| `apps/backend/src/modules/ruleset/domain/use-cases/sync-ruleset.use-case.ts` | `executeLocked` | 33–83 | Sync catalogue |
| `apps/backend/src/modules/project/spi/adapters/project-lint.adapter.ts` | `markPending`, `upsert` | 26–54 | Persistance diagnostics |
| `apps/backend/src/infrastructure/database/schemas/project-lint-state.schema.ts` | `projectLintStateTable` | 5–15 | Dernier état projet |
| `apps/backend/src/modules/project/spi/mappers/project-lint-domain.mapper.ts` | `toModel` | 9–22 | Filtre et résumé |
| `apps/backend/src/modules/project/domain/use-cases/get-project-lint.use-case.ts` | `execute` | 21–41 | Lecture du cache |
| `apps/frontend/src/app/features/projects/components/project-linter-panel/project-linter-panel.component.ts` | polling, conservation du résultat | 298–381 | Affichage |
| `apps/backend/src/infrastructure/storage/local-fs-storage.adapter.ts` | `writeText`, `readText` | 20–28 | Filesystem |
| `packages/oas-spectral/dist/index.js` | configuration, empreinte, pool, wrappers | 94–155, 196–288, 333–651, 772–856 | Variante compilée locale |
| `packages/oas-spectral/dist/lint-openapi-worker.js` | `loadRuleset`, `runSpectral`, messages | 13–60, 92–165 | Cache du pool local |

## 4. Analyse des règles Business BPCE

### 4.1 Git, versions et sélection

`packages/contracts/src/ruleset/platform-presets.ts:6–28` définit Business API, Universal et Main. Business est le défaut, ciblant `main-businessapi-release-ruleset.yaml`.

Cache plateforme : clone `--depth 1 --branch <ref>`, ref `main` par défaut, enregistrement du SHA résolu. La validité compare URL/ref/entrée et existence de fichiers, sans consulter HEAD distant. Le helper catalogue utilise aussi `--branch` : un SHA arbitraire n'est pas directement garanti par ce mécanisme. L'épinglage par SHA nécessite une résolution adaptée.

Le cache backend se situe sous `storageRoot/rulesets-cache`. Le cache observé dans le package n'est pas nécessairement celui du backend. Les presets catalogue sont créés `source: builtin` sans renseignement des métadonnées Git du clone et sont protégés contre sync/update/delete (`assert-ruleset-mutable.ts:7–17`). Comparer le contenu effectif, pas uniquement le nom ou les métadonnées de la ligne.

### 4.2 Graphe observé et overlays

```text
apiora-default-ruleset.yaml
├── rulesets/main-businessapi-release-ruleset.yaml
│   ├── main-ruleset.yaml
│   │   ├── oas/info/datatypes/basepath/path
│   │   ├── http-method/http-status-code/parameter
│   │   └── model/model-response/security
│   ├── documentation-ruleset.yaml
│   ├── public-api-ruleset.yaml
│   └── extensions-ruleset.yaml
└── apiora-needs-ruleset.yaml
```

Sous `packages/oas-spectral/.rulesets-cache/rulesets/` : `main-businessapi-release-ruleset.yaml:17–56`, `main-ruleset.yaml:17–43`, `documentation-ruleset.yaml:17–34`.

`main-businessapi-ruleset.yaml:17–19` ajoute Arazzo au release ; ce n'est pas l'entrée du preset actuel. Les héritages désactivent et réactivent des règles, notamment `spectral:oas` hérité avec `off` et des règles de sécurité du socle désactivées par Business. Comparer le graphe final et ses sévérités.

Les overlays ajoutent Needs après le preset : `ensure-default-ruleset-cache.ts:122–134` et `seed-platform-default-ruleset.service.ts:221–233`.

### 4.3 JavaScript et dépendances

Le catalogue accepte YAML, `.js`, `.mjs`, `.cjs` et copie l'arbre complet hors `.git`, `node_modules`, `.DS_Store`. Le cache plateforme copie uniquement `rulesets/` : une dépendance hors de cet arbre serait absente.

Les modules locaux sécurité, modèle, documentation et OWASP utilisent des `.mjs`. `owasp-extended-ruleset.mjs:1` et `spectral-documentation-ruleset-extended.mjs:1` importent des modules vendoriés sous `imported/`. Leurs commentaires de provenance unpkg n'impliquent pas un téléchargement à chaque lint.

Le bundler installé fournit les modules Spectral intégrés via builtins et possède une résolution CDN pour d'autres imports de packages. Aucun install des dépendances du dépôt importé n'est réalisé ; son package.json ne garantit pas une résolution hermétique.

Preuves dans `node_modules/.pnpm/@stoplight+spectral-ruleset-bundler@1.7.0/node_modules/@stoplight/spectral-ruleset-bundler/dist/` : `presets/runtime.js:8`, `plugins/builtins.js:12–40`, `plugins/skypack.js:8–20`, `plugins/url.js:7–35`.

### 4.4 Anomalies de cache et de version

#### A01 — Sources et artefacts exécutables divergents

- **Criticité : P1. Statut : CONFIRMÉ localement ; implication incidente NON VÉRIFIÉE.**
- **Fichiers/lignes :** `packages/oas-spectral/package.json:9–16` ; `src/lint-openapi-off-thread.ts:47–95` ; `dist/index.cjs:318–319` ; `dist/index.js:94–138, 333–651` ; `dist/lint-openapi-worker.js:13–60`.
- **Mécanisme :** exports vers dist contenant pool/protocole absents des sources, artefacts non suivis par Git.
- **Conséquences :** même checkout, comportement différent selon reconstruction ; distribution partielle potentiellement incohérente.
- **Correction :** build propre et traçable, package cohérent, contrôle CI de reconstruction.
- **Test :** reconstruire dans une copie isolée ; comparer exports, protocoles et checksums avec les fichiers réellement résolus dans les déploiements.

#### A02 — Branche Git figée dans un cache sans actualisation distante

- **Criticité : P1. Statut : CONFIRMÉ.**
- **Fichiers/lignes :** `packages/oas-spectral/src/ensure-default-ruleset-cache.ts:69–98, 192–209` ; `apps/backend/src/infrastructure/config/validate-env.ts:37`.
- **Mécanisme :** URL/ref/entrée identiques et fichiers présents suffisent ; aucune expiration ni vérification distante.
- **Conséquences :** caches initialisés à des dates différentes attachés à différents commits sous `main`.
- **Correction :** version immuable explicitement promue, provenance et prise en charge réelle d'un SHA.
- **Test :** initialiser deux caches avant/après évolution de branche, rappeler ensure sans force, comparer SHA et contenu.

#### A03 — Copies catalogue figées indépendamment du cache

- **Criticité : P1. Statut : CONFIRMÉ.**
- **Fichiers/lignes :** `apps/backend/src/modules/ruleset/domain/services/seed-platform-default-ruleset.service.ts:121–175, 177–201, 204–233`.
- **Mécanisme :** refresh seulement si l'un de trois fichiers manque ; aucun hash. Override monofichier copié à la création seulement.
- **Conséquences :** cache neuf mais ruleset exécuté ancien ; Needs ancien ; changement d'override ignoré par catalogue existant.
- **Correction :** bundles versionnés et migration/promotion explicite ; override autonome ou graphe complet copié.
- **Test :** modifier règle et Needs en conservant les chemins ; redémarrer, comparer hashes catalogue/cache et diagnostics.

#### A08 — Cache Spectral indexé par chemin

- **Criticité : P1 en processus persistant, P2 pour workers ponctuels. Statut : CONFIRMÉ.**
- **Fichiers/lignes :** `packages/oas-spectral/src/lint-openapi.ts:21–33, 74–75` ; `src/ruleset-ref-key.ts:3–9` ; `src/ensure-default-ruleset-cache.ts:151–169, 217–239`.
- **Mécanisme :** instance réutilisée sans version de contenu ; reset local au contexte JS, pas inter-worker. Deux premiers appels peuvent charger indépendamment faute de promesse single-flight.
- **Conséquences :** règles anciennes en mémoire ; chargements redondants ; resolver/fonctions réutilisés. Le worker ponctuel limite la durée du cache.
- **Correction :** cache borné de Ruleset par version immuable, single-flight ; Spectral isolé par tâche au départ.
- **Test :** analyser, changer le fichier au même chemin, réanalyser sans reset ; comparer froid/chaud et appels concurrents.

#### A09 — Empreinte incomplète du pool compilé local

- **Criticité : P1 si ce dist est utilisé. Statut : CONFIRMÉ dans dist uniquement.**
- **Fichiers/lignes :** `packages/oas-spectral/dist/index.js:196–258, 266–288` ; `dist/lint-openapi-worker.js:24–33`.
- **Mécanisme :** parcours extends YAML mais arrêt aux fichiers JS ; imports transitifs ignorés. Fonctions YAML parcourues seulement avec functionsDir explicite. URL représentées par token, pas contenu. Chemins absolus dans le digest.
- **Conséquences :** import JS modifié sans nouvelle clé ; digest différent sous deux racines ; calcul d'empreinte ne fige pas les fichiers chargés plus tard.
- **Correction :** bundle hermétique et immuable, empreinte complète portable, dépendances et moteur identifiés.
- **Test :** modifier uniquement `imported/owasp-ruleset.mjs`, puis une fonction sous functions implicite ; vérifier clé/résultat. Déplacer un bundle identique pour tester la portabilité cible.

## 5. Divergence entre environnements

### 5.1 Ce qui est établi et ce qui manque

A01–A03 peuvent produire des divergences durables avec le même code applicatif ; A04 compare potentiellement des révisions différentes ; A08/A09 dépendent du runner ; A10 conserve des résultats d'une ancienne version de règles. Aucun de ces constats n'attribue à lui seul la cause de l'incident.

Relever pour chaque environnement : digest image, checksum des exécutables chargés, Node/Spectral/bundler, mode worker, hash lockfile ; projet et activeRulesetId, défaut plateforme et storageKey ; hash complet du catalogue effectif avec overlay/Needs ; manifest Git séparément ; hash des octets OpenAPI lus et traces save/start/end/publication ; diagnostics avant/après filtre.

Ne pas exporter toute la configuration ou les variables d'environnement. Un manifest identique ne prouve pas des fichiers identiques. `apps/backend/Dockerfile:3, 22–24, 34–39` épingle Node et installe avec frozen-lockfile ; cela réduit l'hypothèse de versions variables pour ce chemin de build. Le lockfile local fixe core 1.23.0, bundler 1.7.0, rulesets 1.22.2 (`pnpm-lock.yaml:627–633`). L'utilisation de ce chemin dans les déploiements n'est pas établie.

### 5.2 Hypothèses

#### H01 — Ressources externes variables

- **Criticité : P1 conditionnel. Statut : NON VÉRIFIÉ.**
- **Fichiers/lignes :** `packages/oas-spectral/src/resolve-ruleset.ts:22–25` ; dépendance installée `@stoplight/spectral-core/dist/spectral.js:19–39` ; plugins de section 4.3.
- **Mécanisme potentiel :** extends/imports HTTP ou `$ref` dépendant du réseau, contenu distant et resolver.
- **Conséquences :** diagnostics variables, erreurs ou timeout.
- **Correction :** matérialiser/versionner les dépendances, politique explicite de résolution.
- **Test/preuve :** inventorier URI effectivement sollicitées, rejouer ressources figées puis indisponibles. Aucun usage effectif du contrat incident établi.

#### H02 — État mutable métier de fonctions personnalisées

- **Criticité : P1 conditionnel. Statut : SUSPECTÉ, contamination BPCE non démontrée.**
- **Fichiers/lignes :** `packages/oas-spectral/.rulesets-cache/rulesets/model-integrity-ruleset.mjs:23–88`, `security-custom-ruleset.mjs:29–140` ; `packages/oas-spectral/src/lint-openapi.ts:21–44`.
- **Mécanisme potentiel :** closure/module ou mutation du document réutilisés. Les listes examinées sont locales ; les enums module ne prouvent aucun défaut.
- **Conséquences :** dépendance au contrat précédent/worker.
- **Correction :** contrats de pureté et isolation ; ne pas réécrire sans reproduction.
- **Test :** A→A, A→B→A, permutations, multi-worker et entrée gelée dans un harness ; comparer ensembles canoniques.

#### H03 — Versions ou configuration runtime différentes

- **Criticité : P1 conditionnel. Statut : NON VÉRIFIÉ.**
- **Fichiers/lignes :** `packages/oas-spectral/package.json:29–35` ; `apps/backend/Dockerfile:3, 22–39` ; `packages/oas-spectral/dist/index.js:94–138`.
- **Mécanisme potentiel :** autre build, dist ancien, override/preset/mode différent. Les plages du manifest ne prouvent pas une divergence avec lockfile figé.
- **Conséquences :** implémentation ou règles différentes.
- **Correction :** manifeste d'exécution minimal sans secrets.
- **Test/preuve :** comparer valeurs effectives et images, rejouer snapshot/bundle identiques.

### 5.3 Ordre asynchrone et filtre

Spectral installé attend les promesses de règles (`node_modules/.pnpm/@stoplight+spectral-core@1.23.0/node_modules/@stoplight/spectral-core/dist/runner/runner.js:26–58`) puis déduplique/trie (`dist/runner/utils/results.js:5–37`). L'asynchronisme seul ne démontre pas une différence d'ensemble. Séparer ordre, sévérité et contenu.

Le filtre Studio (`packages/oas-diagnostics/src/filter-studio-lint-diagnostics.ts:19–30`) explique des différences attendues avec Spectral brut ; appliquer une même politique aux comparaisons.

## 6. Concurrence et cohérence des diagnostics

#### A04 — Publication sans révision et polling prématurément satisfait

- **Criticité : P1. Statut : CONFIRMÉ pour la course autorisée ; occurrence NON VÉRIFIÉE.**
- **Fichiers/lignes :** `apps/backend/src/modules/project/domain/use-cases/run-project-lint.use-case.ts:60–80` ; `apps/backend/src/modules/project/spi/adapters/project-lint.adapter.ts:26–54` ; `apps/backend/src/infrastructure/database/schemas/project-lint-state.schema.ts:5–15` ; panneau Angular de section 3, lignes 323–350.
- **Mécanisme :** A lit v1 ; B sauve v2/pending ; A publie sans contrôle. lintedAt est une date de fin et suffit à arrêter le polling.
- **Conséquences :** v1 présentée pour v2, ancien ruleset publié après changement de sélection ; résultat B ultérieur éventuellement non relu.
- **Correction :** révision, version de bundle et génération ; publication conditionnelle atomique ; polling ciblant le couple demandé et statut explicite.
- **Test :** suspendre A après lecture, sauver B, libérer A ; refuser publication A. Répéter changement de ruleset et deux réplicas.

#### A05 — Contrat mutable et sauvegarde non transactionnelle

- **Criticité : P1. Statut : CONFIRMÉ pour les garanties absentes ; lecture partielle SUSPECTÉE.**
- **Fichiers/lignes :** `apps/backend/src/infrastructure/storage/local-fs-storage.adapter.ts:20–28` ; `save-project-spec.use-case.ts:76–79` au chemin de section 3 ; `packages/oas-spectral/src/lint-openapi.ts:66–71`.
- **Mécanisme :** writeFile direct au chemin lu plus tard ; absence de snapshot. Stockage, métadonnées, pending et enqueue séparés.
- **Conséquences :** job sur autre révision, lecture pendant écriture possible, fichier changé sans job après erreur intermédiaire, écrasement entre clients.
- **Correction :** snapshot immuable, concurrence optimiste save et outbox ; remplacement atomique local utile mais insuffisant pour fraîcheur.
- **Test :** interleavings contrôlés lecture/écriture ; injection d'erreur à chaque frontière ; saves concurrents avec révision attendue.

#### A06 — Remplacement des bundles sans coordination des lecteurs

- **Criticité : P1 conditionnel. Statut : CONFIRMÉ pour absence d'exclusion ; mélange/corruption SUSPECTÉS.**
- **Fichiers/lignes :** `packages/oas-spectral/src/ensure-default-ruleset-cache.ts:212–236` ; `apps/backend/src/modules/ruleset/domain/helpers/import-ruleset-from-source.ts:315–369` ; `ruleset-operation-lock.ts:1–33` dans le même répertoire ; `apps/backend/src/infrastructure/lint/ruleset-cache.service.ts:30–71`.
- **Mécanisme :** suppression/copie plateforme avec .sync-tmp fixe ; catalogue renommé avant installation. Verrou entre mutations d'un processus, sans lecteur ni single-flight de cache.
- **Conséquences :** fichier temporairement absent, dépendances de versions différentes, syncs interférentes.
- **Correction :** répertoire immuable validé puis promotion d'une référence ; rétention des versions utilisées.
- **Test :** chargement suspendu pendant remplacement, deux syncs simultanées ; vérifier un seul hash de bundle par job.

#### A07 — File volatile et exclusion locale

- **Criticité : P1. Statut : CONFIRMÉ.**
- **Fichiers/lignes :** `apps/backend/src/modules/project/domain/services/project-lint-scheduler.service.ts:15–24, 46–61, 69–119`.
- **Mécanisme :** timers/Map/Set mémoire ; pending effacé à l'arrêt ; erreurs loguées sans reprise durable.
- **Conséquences :** pending sans job après crash, doublons inter-réplicas, écrasements concurrents.
- **Correction :** jobs PostgreSQL, claim/lease atomique, retries bornés, déduplication et publication idempotente.
- **Test :** arrêt avant exécution, crash pendant lint, expiration lease, deux consommateurs ; vérifier reprise et résultat courant.

#### A10 — Sync sans relint des consommateurs

- **Criticité : P1. Statut : CONFIRMÉ.**
- **Fichiers/lignes :** `apps/backend/src/modules/ruleset/domain/use-cases/sync-ruleset.use-case.ts:33–83`, `update-ruleset.use-case.ts:86–166` ; `apps/backend/src/modules/project/domain/use-cases/update-project.use-case.ts:74–79`.
- **Mécanisme :** contenu/métadonnées changés sous la même identité sans programmation des projets ; seule sélection différente déclenche cette branche projet.
- **Conséquences :** diagnostics anciens durablement présentés sans version suffisante.
- **Correction :** promotion de version, invalidation logique et relint des consommateurs selon politique.
- **Test :** changer une règle par sync sans sauver spec ; vérifier nouveau job et version publiée.

#### A11 — URI documentaire perdue

- **Criticité : P2. Statut : CONFIRMÉ pour la perte ; impact SUSPECTÉ.**
- **Fichiers/lignes :** `packages/oas-spectral/src/lint-openapi.ts:44, 66–71` ; `packages/oas-spectral/.rulesets-cache/rulesets/main-businessapi-release-ruleset.yaml:61–88`.
- **Mécanisme :** contenu lu puis passé sans URI source ; overrides du ruleset ciblent des motifs de fichiers.
- **Conséquences :** `$ref` relatifs/overrides sans contexte d'origine attendu ; différence possible avec CLI conservant la source.
- **Correction :** document Spectral avec URI logique et resolver explicites ; sémantique définie pour S3.
- **Test :** ref vers voisin et override par nom ; comparer chaîne seule et document avec source.

#### A12 — Exception assimilée à un résultat terminé

- **Criticité : P2. Statut : CONFIRMÉ.**
- **Fichiers/lignes :** `packages/oas-spectral/src/lint-openapi.ts:41–57`, `src/map-spectral-runtime-errors.ts:29–81` ; `apps/backend/src/modules/project/domain/use-cases/run-project-lint.use-case.ts:69–80` ; cache local `security-custom-ruleset.mjs:15–25`.
- **Mécanisme :** rejet Spectral transformé en diagnostics runtime remplaçant le résultat normal ; publication sans statut dégradé. Certaines fonctions supposent notamment flow.scopes présent.
- **Conséquences :** liste réduite prise pour complète ; erreur de règle masquant d'autres diagnostics.
- **Correction :** statut failed/degraded distinct, cause moteur et dernier résultat valide explicites ; durcissement après reproduction.
- **Test :** exceptions sync/async et flow OAuth incomplet ; vérifier statut et absence de faux succès.

#### A13 — Repli en processus trop largement détecté dans les sources

- **Criticité : P2. Statut : CONFIRMÉ pour le prédicat ; occurrence NON VÉRIFIÉE.**
- **Fichiers/lignes :** `packages/oas-spectral/src/lint-openapi-off-thread.ts:100–135`.
- **Mécanisme :** toute erreur contenant Cannot find module ou ERR_MODULE_NOT_FOUND peut déclencher le repli, au-delà du seul worker absent annoncé par commentaire.
- **Conséquences :** erreur de dépendance rejouée sur thread principal, cache de durée différente, blocage API possible. Le dist local conditionne différemment ce repli.
- **Correction :** disponibilité contrôlée au démarrage, erreur typée et politique explicite.
- **Test :** worker absent, import interne manquant, erreur ruleset ; vérifier le chemin exécuté.

Une tâche doit analyser une entrée immuable, un bundle unique et un moteur identifié. La fin du calcul ne rend pas le résultat courant. Ni la sérialisation locale ni la génération frontend ne remplacent une publication conditionnelle serveur.

## 7. Architecture cible : apps/linter, Node.js, Piscina, PostgreSQL et S3

Cette section est une proposition, pas une configuration déployée observée. Aucun dimensionnement chiffré n'est affirmé.

```text
Angular → NestJS
 → snapshot S3 immuable
 → transaction PostgreSQL : révision courante + job/outbox
apps/linter Node.js
 → claim court avec lease/génération
 → lecture snapshot/bundle exacts et vérification des hashes
 → tâche Piscina, worker persistant
 → résultat identifié et statut explicite
 → publication PostgreSQL conditionnelle
Angular → GET ciblé sur révision/version/statut
```

### 7.1 PostgreSQL et cohérence

Job : projet/workspace, specRevision, objet/version/hash, rulesetVersion, engineVersion/politique de filtre, génération, lease et tentatives. États proposés : queued, running, succeeded, degraded, failed, superseded.

Une stratégie de claim atomique avec `FOR UPDATE SKIP LOCKED` est envisageable ; garder les transactions courtes, hors calcul Spectral. Prévoir leases expirées, reprise, idempotence et backpressure. Publier uniquement si révision/bundle/génération correspondent encore à la demande courante ; conserver séparément dernier résultat valide et job actuel.

### 7.2 S3 et snapshots

Le runner actuel reconstruit un chemin local après un appel StoragePort : remplacer seulement l'adaptateur par S3 ne suffit pas. Revoir le modèle de job et les ports.

Objets immuables par contenu/révision, VersionId si versioning activé et hash applicatif explicite. Ne pas assimiler systématiquement ETag à SHA-256. Écrire l'objet puis valider en base référence et outbox ; absence de transaction S3/PostgreSQL commune à gérer avec retries idempotents et nettoyage d'orphelins.

Bundles complets immuables, cache/extraction locale vérifiés et rétention tant que des tâches les utilisent. Aucune lecture d'une clé latest pour un job versionné. Définir URI logique et resolver pour refs/overrides. Exclure URL signées, tokens et credentials des diagnostics/logs.

### 7.3 Piscina persistant

Exporter une fonction de tâche en remplacement du protocole workerData ponctuel. Piscina ne remplace ni la file durable ni le CAS. Commencer par une tâche CPU active par worker ; dimensionner après mesures représentatives.

Cache borné de Ruleset compilés par version, chargement single-flight ; nouvelle instance Spectral par tâche au départ. Les closures conservées dans Ruleset restent à tester pour pureté. Aucun travail asynchrone ne doit survivre à la fin de tâche ; deadline avec interruption réelle et résultat tardif inoffensif.

Choisir contenu ou chemin local immuable après mesure des transferts. L'idée du fichier temporaire pour gros résultats est réutilisable sous réserve de nettoyage après crash/timeout. Le pool uniquement présent en dist ne doit pas devenir une source maintenue implicite.

### 7.4 Réutilisation hexagonale

| Élément | Réutilisable | Adaptation |
|---|---|---|
| `@apiora/oas-diagnostics` | Mapping, sévérités, résumé, positions, filtre | Versionner politique et distinguer erreurs moteur |
| `resolveRuleset` | Bundling/builtin | Résolution hermétique et bundle identifié |
| Fonctions BPCE | Logique métier | Pureté, répétition, entrées invalides |
| `SpectralRunnerPort` | Frontière moteur | Entrée immuable, URI, statut et versions |
| `ProjectLintPort` | Frontière persistance | CAS et séparation job/résultat |
| `StoragePort` | Abstraction | Objet versionné, fin de l'hypothèse chemin local |
| Scheduler | Coalescence/déduplication comme principes | File et coordination durables |
| Cas d'usage | Sélection et orchestration | Retirer NestJS/IO concret du noyau partagé |

Les ports facilitent l'extraction ; décorateurs NestJS, helpers Git/filesystem dans le domaine et chemins absolus constituent encore des couplages.

## 8. Plan d'action priorisé

### P0 — Établir la reproductibilité avant correction/migration

| Action | Bénéfice | Risque/précaution | Validation |
|---|---|---|---|
| Identifier fichiers chargés/images/mode | Départager A01/H03 | Ne pas exposer env complète | Checksums, résolution Node et versions |
| Capturer snapshot et bundle effectifs | Départager cache/sélection/moteur | Ne pas se fier au seul manifest | Hash arbre catalogue et octets lus |
| Rejouer dans environnement figé isolé | Localiser l'écart | Ne pas modifier volumes déployés | Canonisation avant/après filtre, froid/chaud |

Sortie : exécution attribuable à un exécutable, snapshot et bundle précis. Préserver les preuves avant purge de cache.

### P1 — Intégrité et reprise

| Action | Bénéfice | Risque | Validation |
|---|---|---|---|
| Révisions, snapshots, CAS (A04/A05) | Résultats courants garantis | Migration API/DB | Barrières v1/v2, saves concurrents, changement ruleset |
| Bundles immuables/promotions (A02/A03/A06/A09) | Reproductibilité/rollback | Dépendances oubliées/rétention | Imports JS, hash complet, lecteurs pendant promotion |
| Jobs/outbox/leases/retries (A07) | Reprise crash | Doublons/expiration | Kill/restart, claims concurrents, idempotence |
| Relint consommateurs (A10) | Cohérence des règles | Pic de file | Promotion avec backpressure/supersession |
| Cache versionné borné (A08/A09) | Réutilisation contrôlée | Closures/mémoire | A→B→A, multi-worker, import transitif modifié |

### P2 — Robustesse et extraction

| Action | Bénéfice | Risque | Validation |
|---|---|---|---|
| URI/resolver explicites | refs/overrides cohérents | Sémantique existante changée | Fixtures relatives, motifs, S3 |
| Statuts moteur/repli typé | Pannes visibles | Compatibilité frontend | Exceptions, dépendance manquante, timeout |
| apps/linter et S3/Piscina | API découplée du calcul | Livraison/reprise complexes | Parité, erreurs S3/DB, shutdown |
| Observabilité sans secrets | Investigation reproductible | Cardinalité/exposition | Job/révision/bundle/build/statut contrôlés |
| Mesures avant dimensionnement | Choix justifiés | Corpus biaisé | Contrats représentatifs, froid/chaud, queue/mémoire |

Les tests existants de scheduler couvrent des propriétés locales de coalescence et sérialisation ; ils ne démontrent pas la publication par révision ni la reprise distribuée. Aucun résultat de test n'est revendiqué par cet audit.

## Questions ouvertes pour la revue d'architecture

1. Quels exécutables et modes worker tournent réellement dans chaque environnement ? Les images sont-elles reconstruites intégralement par le Dockerfile observé ?
2. Les projets doivent-ils suivre les nouvelles règles BPCE automatiquement ou conserver une version approuvée ? Qui promeut les versions ?
3. Business désigne-t-il le release actuel ou la variante Arazzo ? Quelle parité avec les autres outils BPCE ?
4. Quelle sémantique pour deux sauvegardes concurrentes : révision optimiste, fusion ou écrasement assumé ?
5. Quels `$ref` et imports réseau autoriser, figer et résoudre depuis S3 ?
6. Une exception de règle invalide-t-elle l'analyse entière ou produit-elle un état degraded ? Quel dernier résultat afficher ?
7. Quelle révision/statut afficher après expiration du polling ?
8. Quels objectifs mesurables de volume, latence, mémoire et reprise dimensionneront Piscina ?
9. Quelle rétention pour snapshots, bundles, résultats superseded et objets orphelins ?
10. Le linter écrit-il directement dans les tables métier ou via un protocole dédié ? Quels droits minimaux ?
11. Quelles fonctions/dépendances admettre dans les bundles et quel niveau d'isolation exiger ?
12. Quels corpus et critères de comparaison parallèle doivent valider la parité avant bascule ?
