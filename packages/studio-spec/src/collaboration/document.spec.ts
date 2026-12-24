import { randomUUID } from 'node:crypto';
import { afterEach, expect, it, vi } from 'vitest';
import { isOpenApiStudioContentTooLarge } from '@apiora/contracts';
import { ModelingYamlDocument } from '../modeling-yaml-document';
import { reorderModelingYaml } from '../modeling-yaml-order';
import { renameApiPath } from '../paths-rename';
import { WorkingDocument } from './document';
import type { Intent } from './document';
import { renameSchema } from './schema-rename';
import { patchVisibleLine } from './visible-edit';

const BASE = 'openapi: 3.1.0\ninfo: { title: Orders, version: 1.0.0 }\npaths: {}\n';
const SCHEMAS = `components:
  schemas:
    Order:
      type: object
      properties:
        id: { type: string }
        parent: { $ref: '#/components/schemas/Order' }
    Link:
      $ref: '#/components/schemas/Order'
`;
const docs: WorkingDocument[] = [];
function keep(doc: WorkingDocument) {
  docs.push(doc);
  return doc;
}
function seed(source = BASE) {
  return keep(WorkingDocument.seed({ revision: '17', epoch: randomUUID() }, source));
}
function fork(doc: WorkingDocument) {
  return keep(doc.fork());
}
function mustPlan(intent: Intent | null) {
  if (!intent) throw Error('Missing proposal');
  return intent;
}
afterEach(() => {
  for (const doc of docs.splice(0)) doc.destroy();
  vi.restoreAllMocks();
});

it.each(['swagger: "2.0"', 'openapi: 3.0.3', 'openapi: 3.1.0'])(
  'keeps exact mixed lexical source for %s',
  (header) => {
    for (const eol of ['\n', '\r\n']) {
      const source =
        '\uFEFF' +
        [
          header,
          '# Café 🚀  ',
          'info: { title: Orders, version: 1.0.0 }',
          'paths: {}',
          'x-public: &marker { label: true }',
          'x-copy: *marker',
          'x-literal: |+',
          '  preserve  ',
          '',
          'x-folded: >-',
          '  text  ',
          '? "x-quoted"',
          ': value',
          'x-apiora-needs: { whos: Users }',
          'x-future: { patternProperties: { ".*": false } }',
          header.startsWith('swagger') ? 'definitions:' : 'components:\n  schemas:',
          '    Loop: { $ref: "' +
            (header.startsWith('swagger') ? '#/definitions/Loop' : '#/components/schemas/Loop') +
            '" }',
          '',
        ]
          .join('\n')
          .replaceAll('\n', eol);
      const a = seed(source),
        b = fork(a);
      expect(b.source).toBe(source);
      a.edit(source.indexOf('🚀'), 2, '🛰');
      b.edit(source.indexOf('Orders'), 6, 'Catalog');
      a.receive(b.encode());
      b.receive(a.encode());
      for (const doc of [a, b])
        expect(doc.source).toBe(source.replace('🚀', '🛰').replace('Orders', 'Catalog'));
      expect(() => a.edit(a.source.indexOf('🛰') + 1, 0, 'x')).toThrow();
      expect(() => a.edit(0, 0, '\uD800')).toThrow();
    }
  },
);

it.each([2, 3, 4])(
  'converges %i disconnected replicas under reordered duplicated deltas',
  (count) => {
    for (const initial of [17, 419, 20261224]) {
      let state = initial;
      const random = () => {
        state = (1664525 * state + 1013904223) >>> 0;
        return state;
      };
      const owner = seed(BASE + '# A\n# B\n# C\n# D\n');
      const peers = Array.from({ length: count }, () => fork(owner));
      const operations: string[] = [];
      let expected = owner.source;
      const updates = peers.flatMap((peer, index) => {
        const marker = '# ' + String.fromCharCode(65 + index);
        let suffix = '';
        const list = Array.from({ length: 8 }, () => {
          const vector = peer.vector(),
            letter = String.fromCharCode(97 + (random() % 26));
          peer.edit(peer.source.indexOf(marker) + marker.length + suffix.length, 0, letter);
          operations.push(marker + letter);
          suffix += letter;
          return peer.encode(vector);
        });
        expected = expected.replace(marker, marker + suffix);
        return list;
      });
      for (const peer of [...peers, owner]) {
        const pending = [...updates, ...updates];
        while (pending.length) {
          const [next] = pending.splice(random() % pending.length, 1);
          if (next) peer.receive(next);
        }
        peer.receive(owner.encode(peer.vector()));
        expect(peer.source, JSON.stringify({ initial, count, operations })).toBe(expected);
      }
    }
  },
);

it('rejects independent duplicate seeds and keeps deletion identity separate from clocks', () => {
  const a = seed(),
    b = seed();
  expect(() => a.receive(b.encode())).toThrow('Foreign seed');
  const vector = a.vector(),
    version = a.version;
  a.edit(0, 1, '');
  expect(a.vector()).toEqual(vector);
  expect(a.version).toBeGreaterThan(version);
  expect(a.committedRevision).toBe('17');
});

it('maps the original split-source fixture without rewriting hidden blocks', () => {
  const source =
    '# Public header\r\nopenapi: 3.0.3\r\n"x-apiora-needs":\r\n  whos: "Users" # preserved\r\n# Public info\r\ninfo: { title: "Orders", version: 1.0.0 }\r\nx-public: { unknown: true }\r\nx-apiora-unknown: { future: [1, 2] }\r\npaths: {}\r\n';
  const doc = seed(source);
  const before = doc.visible;
  if (!before) throw Error('Missing projection');
  expect(before.text).not.toContain('x-apiora-');
  const intent = doc.plan((snapshot) =>
    patchVisibleLine(snapshot, before, before.text.replace('Orders', 'Payments')),
  );
  expect(doc.apply(mustPlan(intent)).status).toBe('applied');
  expect(doc.source).toBe(source.replace('Orders', 'Payments'));
  expect(doc.plan((snapshot) => patchVisibleLine(snapshot, before, 'paths: {}'))).toBeNull();
});

it('uses one lazy projection per observed version and no AST for delta delivery', () => {
  const parse = vi.spyOn(ModelingYamlDocument, 'fromMutation');
  const a = seed(),
    b = fork(a);
  a.edit(0, 0, '# note\n');
  b.receive(a.encode());
  expect(parse).not.toHaveBeenCalled();
  expect(b.projection?.source).toBe(b.source);
  expect(b.projection).toBe(b.lastValid);
  expect(parse).toHaveBeenCalledTimes(1);
});

it.each([
  'x: "',
  'x: { a:',
  'x:\n  nested: true\n bad: true',
  'x: [1,',
  'x: a\nx: b',
  'x: *absent',
  'x: &',
])('retains invalid draft %j and recovers after repair', (bad) => {
  const a = seed(),
    b = fork(a);
  const last = b.projection;
  expect(last).toBeDefined();
  a.edit(BASE.length, 0, bad);
  b.receive(a.encode());
  expect(b.projection).toBeUndefined();
  expect(b.source).toBe(BASE + bad);
  expect(b.lastValid).toBe(last);
  expect(b.plan(() => BASE)).toBeNull();
  b.edit(BASE.length, bad.length, 'x: repaired\n');
  a.receive(b.encode());
  expect(a.projection?.source).toBe(BASE + 'x: repaired\n');
});

it('converges invalid concurrent mappings without treating duplicate keys as a valid projection', () => {
  const a = seed(),
    b = fork(a);
  a.edit(BASE.length, 0, 'x: a\n');
  b.edit(BASE.length, 0, 'x: b\n');
  a.receive(b.encode());
  b.receive(a.encode());
  expect(b.source).toBe(a.source);
  expect(a.source).toContain('x: a\n');
  expect(a.source).toContain('x: b\n');
  expect(a.projection).toBeUndefined();
});

it('rewrites recursive and external uses atomically and preserves remote edits through undo and redo', () => {
  const source = BASE + SCHEMAS;
  const a = seed(source),
    b = fork(a);
  const position = a.position(source.indexOf('Link:'));
  const version = a.version;
  expect(
    a.apply(mustPlan(a.plan((snapshot) => renameSchema(snapshot, 'Order', 'Invoice')))),
  ).toEqual({ status: 'applied', splices: 3 });
  const renamed = source.replace('    Order:', '    Invoice:').replaceAll('/Order', '/Invoice');
  expect(a.source).toBe(renamed);
  expect(a.version).toBe(version + 1);
  expect(a.resolve(position)).toBe(renamed.indexOf('Link:'));
  b.receive(a.encode());
  b.edit(0, 0, '# remote\n');
  a.receive(b.encode(a.vector()));
  expect(a.undo()).toBe(true);
  expect(a.source).toBe('# remote\n' + source);
  b.receive(a.encode());
  b.edit(0, 0, '# more\n');
  a.receive(b.encode());
  expect(a.redo()).toBe(true);
  expect(a.source).toBe('# more\n# remote\n' + renamed);
  b.receive(a.encode());
  b.undo();
  a.receive(b.encode());
  expect(a.source).toBe('# remote\n' + renamed);
});

it('refuses protected model aliases', () => {
  const doc = seed(BASE + SCHEMAS.replace('Order:', 'Order: &shared') + '    Copy: *shared\n');
  expect(doc.plan((snapshot) => renameSchema(snapshot, 'Order', 'Invoice'))).toBeNull();
});

it('uses the existing Paths adapter and never moves a stale operation', () => {
  const source = BASE.replace(
    'paths: {}',
    `paths:
  /orders:
    get:
      operationId: listOrders
      responses:
        '200':
          description: OK
          links:
            next:
              operationRef: '#/paths/~1orders/get'`,
  );
  const a = seed(source);
  const intent = mustPlan(
    a.plan(
      (snapshot) =>
        renameApiPath(snapshot.fork().toJS(), source, '/orders', '/invoices')?.persistedYaml ??
        null,
    ),
  );
  expect(intent.proposed).toContain('#/paths/~1invoices/get');
  expect(a.apply(intent).status).toBe('applied');
  expect(a.source).toBe(
    source
      .replace('/orders:', '"/invoices":')
      .replace("'#/paths/~1orders/get'", '"#/paths/~1invoices/get"'),
  );
  a.undo();
  expect(a.source).toBe(source);
  const stale = mustPlan(a.plan(() => intent.proposed));
  a.edit(source.indexOf('listOrders'), 10, 'findOrders');
  expect(a.apply(stale).status).toBe('conflict');
  expect(a.source).toBe(source.replace('listOrders', 'findOrders'));
});

it.each([
  ['same scalar', 'Orders', 'Books', 'Orders', 'Pets'],
  ['different schemas', 'type: string', 'type: integer', 'Link:', 'OtherLink:'],
  ['same schema', 'type: string', 'type: number', 'type: string', 'type: boolean'],
  ['reference race', 'Order:', 'Invoice:', '/Order', '/User'],
  ['remove versus modify', '        id: { type: string }\n', '', 'type: string', 'type: number'],
  ['reorder versus nested edit', SCHEMAS, '', 'type: string', 'type: number'],
])('retains the proposal and current text for %s', (_, old, value, target, replacement) => {
  const source = BASE + SCHEMAS;
  const owner = seed(source),
    peer = fork(owner);
  const intent = mustPlan(
    owner.plan((snapshot) =>
      old === SCHEMAS
        ? (reorderModelingYaml(source, ['components', 'schemas'], 'Order', 'Link', [], snapshot)
            ?.yaml ?? null)
        : old === 'Order:'
          ? renameSchema(snapshot, 'Order', 'Invoice')
          : source.replace(old, value),
    ),
  );
  peer.edit(source.indexOf(target), target.length, replacement);
  owner.receive(peer.encode());
  const current = source.replace(target, replacement);
  expect(owner.apply(intent)).toEqual({ status: 'conflict', intent, current });
  expect(owner.source).toBe(current);
});

it.each([
  ['units', '#'.repeat(499999), 'X'],
  ['lines', '#\r\n'.repeat(19999), 'X\r\n'],
])('quarantines combined excess and dependent updates for %s', (_, source, insert) => {
  const owner = seed(source),
    a = fork(owner),
    b = fork(owner),
    c = fork(owner);
  a.edit(0, 0, insert);
  b.edit(0, 0, insert);
  expect(isOpenApiStudioContentTooLarge(b.source)).toBe(false);
  expect(owner.preflight(a.encode())).toBe('accepted');
  const accepted = owner.observe();
  const acceptedVector = owner.vector();
  const rejected = b.encode(),
    divergent = fork(owner);
  divergent.receive(rejected);
  expect(divergent.source).toBe(insert + insert + source);
  expect(isOpenApiStudioContentTooLarge(divergent.source)).toBe(true);
  expect(owner.preflight(rejected)).toBe('oversized');
  expect(owner.vector()).not.toEqual(b.vector());
  const vector = b.vector();
  b.edit(0, 1, 'Y');
  expect(owner.preflight(b.encode(vector))).toBe('quarantined');
  expect(owner.preflight(rejected)).toBe('quarantined');
  expect(owner.preflight(b.encode())).toBe('quarantined');
  expect(owner.observe()).toEqual(accepted);
  expect(owner.vector()).toEqual(acceptedVector);
  expect(owner.undo()).toBe(false);
  const recovery = b.source;
  expect(recovery).toBe('Y' + insert.slice(1) + source);
  expect(owner.source).toBe(a.source);
  c.edit(0, 1, '');
  expect(owner.preflight(c.encode())).toBe('accepted');
  expect(owner.source).toBe(insert + source.slice(1));
  const resumed = fork(owner);
  expect(resumed.source).toBe(owner.source);
  expect(resumed.vector()).toEqual(owner.vector());
  resumed.edit(0, 1, 'Z');
  expect(owner.preflight(resumed.encode())).toBe('accepted');
  expect(owner.source).toBe(resumed.source);
  expect(owner.preflight(rejected)).toBe('quarantined');
  expect(b.source).toBe(recovery);
});

it('counts supplementary text in UTF-16 and accepts a reduced mixed splice on a fresh replica', () => {
  const owner = seed('#'.repeat(499999)),
    peer = fork(owner);
  peer.edit(0, 0, '🚀');
  expect(owner.preflight(peer.encode())).toBe('oversized');
  const fresh = fork(owner);
  fresh.edit(0, 1, '🚀');
  expect(owner.preflight(fresh.encode())).toBe('accepted');
  expect(owner.source).toBe('🚀' + '#'.repeat(499998));
});

it('destroys document observers, projection and local history idempotently', () => {
  for (let i = 0; i < 100; i++) {
    const a = seed();
    a.edit(0, 0, '# hello\n');
    expect(a.projection).toBeDefined();
    a.destroy();
    a.destroy();
    expect(() => a.undo()).toThrow('Released');
    expect(() => a.encode()).toThrow('Released');
  }
});

it('merges disjoint text lines but keeps overlapping scalar alternatives for review', () => {
  const owner = seed(),
    peer = fork(owner),
    base = owner.observe();
  owner.edit(BASE.indexOf('Orders'), 6, 'Billing');
  peer.edit(BASE.indexOf('Orders'), 6, 'Catalog');
  expect(owner.reconcile(base, peer)).toMatchObject({
    status: 'conflict',
    current: BASE.replace('Orders', 'Billing'),
    proposed: BASE.replace('Orders', 'Catalog'),
  });
  const other = seed(),
    remote = fork(other),
    initial = other.observe();
  other.edit(BASE.indexOf('Orders'), 6, 'Inventory');
  remote.edit(BASE.indexOf('3.1.0'), 5, '3.0.3');
  expect(other.reconcile(initial, remote).status).toBe('accepted');
  expect(other.source).toBe(BASE.replace('Orders', 'Inventory').replace('3.1.0', '3.0.3'));
});

it('moves a schema atomically and edits a nested property without changing neighboring text', () => {
  const source = BASE + SCHEMAS;
  const doc = seed(source);
  const move = mustPlan(
    doc.plan(
      (snapshot) =>
        reorderModelingYaml(source, ['components', 'schemas'], 'Order', 'Link', [], snapshot)
          ?.yaml ?? null,
    ),
  );
  const [head, tail] = SCHEMAS.split('    Link:');
  const expected =
    BASE + 'components:\n  schemas:\n    Link:' + tail + head?.slice(head.indexOf('    Order:'));
  expect(move.proposed).toBe(expected);
  expect(doc.apply(move).status).toBe('applied');
  expect(doc.source).toBe(expected);
  const nested = mustPlan(
    doc.plan((snapshot) => snapshot.source.replace('type: string', 'type: integer')),
  );
  expect(doc.apply(nested).status).toBe('applied');
  expect(doc.source).toBe(expected.replace('type: string', 'type: integer'));
  doc.undo();
  doc.undo();
  expect(doc.source).toBe(source);
});

it('rejects a stale export that would drop private metadata, invalid forms and oversized proposals', () => {
  const source = BASE + 'x-apiora-custom: { version: 1 }\n';
  const doc = seed(source);
  for (const draft of [BASE, source + 'x: [', source + '#'.repeat(500000)]) {
    const intent = mustPlan(doc.plan(() => draft));
    expect(doc.apply(intent)).toEqual({ status: 'refused', intent });
    expect(doc.source).toBe(source);
  }
});

it('requires a causal prefix before accepting a dependent delta', () => {
  const owner = seed(),
    peer = fork(owner);
  peer.edit(0, 0, '# note\n');
  const first = peer.encode(owner.vector()),
    vector = peer.vector();
  peer.edit(2, 0, 'new ');
  const second = peer.encode(vector);
  expect(owner.preflight(second)).toBe('dependency');
  expect(owner.source).toBe(BASE);
  expect(owner.preflight(first)).toBe('accepted');
  expect(owner.preflight(second)).toBe('accepted');
  expect(owner.source).toBe('# new note\n' + BASE);
});

it('preserves disjoint local histories after reconnect and exact undo', () => {
  const a = seed(),
    b = fork(a);
  a.edit(0, 0, '# first\n');
  b.edit(BASE.length, 0, '# second\n');
  a.receive(b.encode(a.vector()));
  b.receive(a.encode(b.vector()));
  a.undo();
  b.receive(a.encode(b.vector()));
  expect(b.source).toBe(BASE + '# second\n');
  b.undo();
  a.receive(b.encode(a.vector()));
  expect(a.source).toBe(BASE);
});

it('preserves quoted Swagger definitions and skips examples when renaming a model', () => {
  const source =
    'swagger: "2.0"\r\ninfo: { title: Orders, version: 1.0.0 }\r\npaths: {}\r\ndefinitions:\r\n  "Order": { type: string }\r\n  Copy: { $ref: "#/definitions/Order" }\r\n  Demo: { example: { $ref: "#/definitions/Order" } }\r\n';
  const doc = seed(source);
  const proposal = mustPlan(doc.plan((snapshot) => renameSchema(snapshot, 'Order', 'Invoice')));
  expect(doc.apply(proposal).status).toBe('applied');
  expect(doc.source).toBe(source.replace('"Order":', '"Invoice":').replace('/Order', '/Invoice'));
});

it('stages independently identical replacements instead of duplicating their contents', () => {
  const owner = seed(),
    peer = fork(owner),
    base = owner.observe();
  for (const doc of [owner, peer]) doc.edit(BASE.indexOf('Orders'), 6, 'Billing');
  const raw = fork(owner);
  raw.receive(peer.encode());
  expect(raw.source).toBe(BASE.replace('Orders', 'BillingBilling'));
  expect(owner.reconcile(base, peer).status).toBe('conflict');
  expect(owner.source).toBe(BASE.replace('Orders', 'Billing'));
  const synced = fork(owner);
  expect(owner.reconcile(base, synced).status).toBe('accepted');
});

it('requires review when an offline edit adds a use after the owner has renamed a schema', () => {
  const owner = seed(BASE + SCHEMAS),
    peer = fork(owner),
    base = owner.observe();
  const rename = mustPlan(owner.plan((snapshot) => renameSchema(snapshot, 'Order', 'Invoice')));
  expect(owner.apply(rename).status).toBe('applied');
  peer.edit(peer.source.length, 0, "    Late: { $ref: '#/components/schemas/Order' }\n");
  expect(owner.reconcile(base, peer)).toEqual({
    status: 'conflict',
    base,
    current: rename.proposed,
    proposed: peer.source,
  });
  expect(owner.source).toBe(rename.proposed);
});

it('distinguishes parseable source from a usable OpenAPI shape and a resolvable local reference', () => {
  const doc = seed(BASE + SCHEMAS);
  doc.edit(doc.source.indexOf('paths: {}'), 9, 'paths: []');
  expect(doc.projection?.fork().toJS().paths).toEqual([]);
  doc.undo();
  doc.edit(doc.source.indexOf('/Order'), 6, '/Missing');
  const schemas = doc.projection?.fork().toJS().components.schemas;
  expect(schemas.Order.properties.parent.$ref).toBe('#/components/schemas/Missing');
  expect(schemas).not.toHaveProperty('Missing');
});

it('refuses a delayed title edit even when the old line occurs only in a description', () => {
  const original = 'info:\n  title: Orders\n';
  const doc = seed(original);
  const before = doc.visible;
  if (!before) throw Error('Missing projection');
  const current = 'info:\n  title: Billing\n  description: "  title: Orders"\n';
  doc.edit(0, original.length, current);
  const intent = doc.plan((snapshot) =>
    patchVisibleLine(snapshot, before, before.text.replace('Orders', 'Catalog')),
  );
  if (intent) doc.apply(intent);
  expect(doc.source).toBe(current);
  expect(intent).toBeNull();
});

it.each([
  '? x-apiora-private\n:',
  '"x-apiora-private":',
  '!!str x-apiora-private:',
  '&private x-apiora-private:',
])('preserves the full private entry including %s', (key) => {
  for (const newline of ['\n', '\r\n']) {
    const source = (
      '\uFEFFopenapi: 3.1.0\n' +
      key +
      ' { value: "🚀" } # secret\n# public\ninfo:\n  title: Orders\n  description: "  title: Orders"\nx-copy: &copy "café"\nx-alias: *copy\n'
    ).replaceAll('\n', newline);
    const doc = seed(source);
    const view = doc.visible;
    if (!view) throw Error('Missing projection');
    expect(view.text).not.toContain('private');
    const changed = view.text.replace('Orders', 'Catalog');
    const intent = mustPlan(doc.plan((snapshot) => patchVisibleLine(snapshot, view, changed)));
    expect(doc.apply(intent).status).toBe('applied');
    expect(doc.source).toBe(source.replace('Orders', 'Catalog'));
    const invalid = mustPlan(
      doc.plan((snapshot) =>
        snapshot.source.replace(key.replaceAll('\n', newline), 'x-apiora-private:'),
      ),
    );
    expect(doc.apply(invalid).status).toBe('refused');
    expect(doc.undo()).toBe(true);
    expect(doc.source).toBe(source);
  }
});

it('preserves private aliases when the referenced public anchor changes', () => {
  const source = BASE + 'x-public: &shared { name: Orders }\nx-apiora-private: *shared\n';
  const doc = seed(source);
  const intent = mustPlan(doc.plan(() => source.replace('name: Orders', 'name: Catalog')));
  expect(doc.apply(intent).status).toBe('refused');
  expect(doc.source).toBe(source);
  expect(doc.undo()).toBe(false);
});

it('rejects foreign observations and stale projections after an exact undo without changing history', () => {
  const doc = seed(),
    peer = fork(doc);
  const view = doc.visible;
  if (!view) throw Error('Missing projection');
  const foreign = mustPlan(peer.plan(() => BASE.replace('Orders', 'Catalog')));
  expect(doc.version).toBe(peer.version);
  expect(doc.apply(foreign).status).toBe('conflict');
  expect(
    doc.plan((snapshot) =>
      patchVisibleLine(snapshot, peer.visible ?? view, view.text.replace('Orders', 'Catalog')),
    ),
  ).toBeNull();
  const stale = mustPlan(doc.plan(() => BASE.replace('Orders', 'Catalog')));
  doc.edit(0, 0, '# retained\n');
  expect(doc.undo()).toBe(true);
  const state = doc.observe(),
    vector = doc.vector();
  expect(
    doc.plan((snapshot) =>
      patchVisibleLine(snapshot, view, view.text.replace('Orders', 'Catalog')),
    ),
  ).toBeNull();
  expect(doc.apply(stale).status).toBe('conflict');
  expect(doc.apply(mustPlan(doc.plan(() => BASE + 'bad: ['))).status).toBe('refused');
  expect(doc.observe()).toEqual(state);
  expect(doc.vector()).toEqual(vector);
  expect(doc.undo()).toBe(false);
  expect(doc.redo()).toBe(true);
  expect(doc.source).toBe('# retained\n' + BASE);
});

it('refuses a public alias of a hidden anchor and ambiguous trailing insertions', () => {
  const shared = seed(BASE + 'x-apiora-secret: &hidden { key: value }\nx-other: *hidden\n');
  expect(shared.visible).toBeUndefined();
  expect(
    shared.apply(mustPlan(shared.plan((snapshot) => snapshot.source.replace('Orders', 'Catalog'))))
      .status,
  ).toBe('refused');
  const doc = seed(BASE + 'x-apiora-private: {}');
  const view = doc.visible;
  if (!view) throw Error('Missing projection');
  expect(
    doc.plan((snapshot) => patchVisibleLine(snapshot, view, view.text + 'title: Catalog')),
  ).toBeNull();
});
