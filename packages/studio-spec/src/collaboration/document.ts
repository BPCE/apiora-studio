import { isOpenApiStudioContentTooLarge } from '@apiora/contracts';
import { isMap, isNode, isScalar, parseDocument, visit } from 'yaml';
import * as Y from 'yjs';
import { stripStudioSourceRanges } from '../studio-yaml-source';
import { ModelingYamlDocument } from '../modeling-yaml-document';
import { boundary, changes, changedText } from './source-edits';

type Identity = Readonly<{ epoch: string; revision: string }>;
type Update = { sender: object; identity: Identity; bytes: Uint8Array };
type Observation = { owner: object; identity: Identity; version: number; source: string };
export type Intent = { base: Observation; proposed: string };
const LOCAL = Symbol('local');

/** In-process, trusted replicas only. One seed per room. No transport or storage. */
export class WorkingDocument {
  private readonly sender = {};
  private readonly refused = new WeakSet<object>();
  private readonly doc = new Y.Doc();
  private readonly text = this.doc.getText('yaml');
  private readonly history = new Y.UndoManager(this.text, {
    trackedOrigins: new Set([LOCAL]),
    captureTimeout: 0,
  });
  private clock = 0;
  private lastStructuredChange = -1;
  private previous?: ModelingYamlDocument;
  private parsedAt = -1;
  private current?: ReturnType<typeof project>;
  private readonly changed = () => {
    this.clock++;
  };

  private constructor(private readonly identity: Identity) {
    this.text.observe(this.changed);
  }

  static seed(identity: Identity, source: string) {
    if (
      !identity.epoch ||
      !identity.revision ||
      isOpenApiStudioContentTooLarge(source) ||
      !wellFormed(source)
    )
      throw new Error('Invalid seed');
    const room = new WorkingDocument(Object.freeze({ ...identity }));
    room.text.insert(0, source);
    return room;
  }

  fork() {
    this.check();
    const peer = new WorkingDocument(this.identity);
    peer.receive(this.encode());
    return peer;
  }

  private check() {
    if (this.doc.isDestroyed) throw new Error('Released document');
  }

  get source() {
    this.check();
    return this.text.toString();
  }

  get epoch() {
    return this.identity.epoch;
  }

  get committedRevision() {
    return this.identity.revision;
  }

  get version() {
    return this.clock;
  }

  get lastValid() {
    this.check();
    return this.previous;
  }

  get projection() {
    this.check();
    if (this.parsedAt !== this.clock) {
      this.parsedAt = this.clock;
      try {
        this.current = project(this.source);
        this.previous = this.current.model;
      } catch {
        this.current = undefined;
      }
    }
    return this.current?.model;
  }

  get visible() {
    return this.projection && this.current?.visible;
  }

  observe(): Observation {
    return {
      owner: this.sender,
      identity: this.identity,
      version: this.clock,
      source: this.source,
    };
  }

  position(index: number) {
    if (!boundary(this.source, index)) throw new RangeError('Invalid position');
    return Y.createRelativePositionFromTypeIndex(this.text, index);
  }

  resolve(position: Y.RelativePosition) {
    this.check();
    return Y.createAbsolutePositionFromRelativePosition(position, this.doc)?.index;
  }

  vector() {
    this.check();
    return Y.encodeStateVector(this.doc);
  }

  encode(vector?: Uint8Array): Update {
    this.check();
    return {
      identity: this.identity,
      sender: this.sender,
      bytes: Y.encodeStateAsUpdate(this.doc, vector),
    };
  }

  // Only for accepted updates or isolated convergence experiments.
  receive(update: Update) {
    this.check();
    if (update.identity !== this.identity) throw new Error('Foreign seed');
    Y.applyUpdate(this.doc, update.bytes);
  }

  edit(offset: number, count: number, insert: string) {
    const source = this.source;
    if (
      !boundary(source, offset) ||
      !Number.isSafeInteger(count) ||
      count < 0 ||
      !boundary(source, offset + count) ||
      !wellFormed(insert)
    )
      throw new RangeError('Invalid UTF-16 splice');
    this.doc.transact(() => {
      if (count) this.text.delete(offset, count);
      if (insert) this.text.insert(offset, insert);
    }, LOCAL);
  }

  plan(mutate: (snapshot: ModelingYamlDocument) => string | null): Intent | null {
    const snapshot = this.projection;
    if (!snapshot) return null;
    const base = this.observe();
    const proposed = mutate(snapshot);
    return proposed === null ? null : { base, proposed };
  }

  // Structured intents must be serialized here, never merged as peer binary writes.
  apply(intent: Intent) {
    const { base, proposed } = intent;
    if (
      base.owner !== this.sender ||
      base.identity !== this.identity ||
      base.version !== this.clock ||
      base.source !== this.source
    )
      return { status: 'conflict', intent, current: this.source } as const;
    if (!this.projection || !wellFormed(proposed) || isOpenApiStudioContentTooLarge(proposed))
      return { status: 'refused', intent } as const;
    let next: ReturnType<typeof project>;
    try {
      next = project(proposed);
    } catch {
      return { status: 'refused', intent } as const;
    }
    if (
      this.current?.protectedAliases ||
      next.protectedAliases ||
      this.current?.metadata !== next.metadata
    )
      return { status: 'refused', intent } as const;
    const edits = changes(base.source, proposed);
    this.doc.transact(() => {
      for (const { offset, before, after } of edits) {
        if (before) this.text.delete(offset, before.length);
        if (after) this.text.insert(offset, after);
      }
    }, LOCAL);
    this.lastStructuredChange = this.clock;
    this.current = next;
    this.previous = next.model;
    this.parsedAt = this.clock;
    return { status: 'applied', splices: edits.length } as const;
  }

  undo() {
    this.check();
    return !!this.history.undo();
  }

  redo() {
    this.check();
    return !!this.history.redo();
  }

  // Trusted three-way text experiment. Only disjoint single-line edits
  // can bypass review. Structured intents always require their exact base.
  reconcile(base: Observation, peer: WorkingDocument, protectMetadata = false) {
    if (
      base.owner !== this.sender ||
      base.identity !== this.identity ||
      peer.identity !== this.identity
    )
      throw new Error('Foreign seed');
    const current = this.source;
    const proposed = peer.source;
    const conflict = { status: 'conflict', base, current, proposed } as const;
    if (proposed === base.source) return { status: 'unchanged' } as const;
    if (this.lastStructuredChange > base.version || peer.lastStructuredChange >= 0) return conflict;

    let expected = proposed;
    if (current !== base.source && current !== proposed) {
      const local = changedText(base.source, current);
      const remote = changedText(base.source, proposed);
      const line = (offset: number) => base.source.slice(0, offset).lastIndexOf('\n');
      if (
        line(local.offset) === line(remote.offset) ||
        /[\r\n]/.test(local.before + local.after + remote.before + remote.after)
      )
        return conflict;
      const start =
        remote.offset +
        (local.offset < remote.offset ? local.after.length - local.before.length : 0);
      expected =
        current.slice(0, start) + remote.after + current.slice(start + remote.before.length);
    }
    // Identical visible strings can contain distinct concurrent insertions.
    // Accept only if the actual staged merge reproduces the intended text.
    let verified: ReturnType<typeof project> | undefined;
    if (protectMetadata) {
      if (isOpenApiStudioContentTooLarge(expected))
        return { status: 'oversized', proposed } as const;
      // Escaped keys may also resolve to private metadata. Fail closed on ambiguous YAML.
      if (/x-apiora-|\\/u.test(current) || /x-apiora-|\\/u.test(expected)) {
        try {
          const before =
            this.parsedAt === this.clock && this.current ? this.current : project(current);
          const after = project(expected);
          if (
            before.protectedAliases ||
            after.protectedAliases ||
            before.metadata !== after.metadata
          )
            return conflict;
          verified = after;
        } catch {
          return conflict;
        }
      }
    }
    const status = this.preflight(peer.encode(this.vector()), expected);
    // Reuse only the projection of the exact source verified by preflight.
    if (status === 'accepted' && verified) {
      this.current = verified;
      this.previous = verified.model;
      this.parsedAt = this.clock;
    }
    return status === 'conflict' ? conflict : ({ status, proposed } as const);
  }

  // Stage complete trusted deltas, including deletions. The caller retains the
  // rejected replica for export and replaces it with a fresh fork to resume.
  preflight(update: Update, expected?: string) {
    this.check();
    if (this.refused.has(update.sender)) return 'quarantined';
    const candidate = this.fork();
    try {
      candidate.receive(update);
      if (candidate.doc.store.pendingStructs || candidate.doc.store.pendingDs) return 'dependency';
      if (isOpenApiStudioContentTooLarge(candidate.source)) {
        this.refused.add(update.sender);
        return 'oversized';
      }
      if (expected !== undefined && candidate.source !== expected) return 'conflict';
      this.receive(update);
      return 'accepted';
    } finally {
      candidate.destroy();
    }
  }

  destroy() {
    if (this.doc.isDestroyed) return;
    this.text.unobserve(this.changed);
    this.history.clear();
    this.history.destroy();
    this.current = this.previous = undefined;
    this.doc.destroy();
  }
}

function wellFormed(text: string) {
  return !/[\uD800-\uDFFF]/u.test(text);
}

function project(source: string) {
  const document = parseDocument(source, { uniqueKeys: true, keepSourceTokens: true });
  if (!isMap(document.contents)) throw new Error('Expected YAML mapping');
  const model = ModelingYamlDocument.fromMutation(source, document);
  const root = document.contents;
  const blocks: string[] = [];
  const removed: { offset: number; length: number }[] = [];
  let protectedAliases = false;
  let cursor = 0;
  let text = '';
  for (const pair of root.items) {
    const { key, value } = pair;
    if (!isScalar(key) || !String(key.value).startsWith('x-apiora-')) continue;
    if (!key.range || !isNode(value) || !value.range || !pair.srcToken)
      throw new Error('Ambiguous private block');
    // Match the source stripper, including tokens outside the scalar range.
    const prefix = pair.srcToken.start.find(
      ({ type }) => type === 'explicit-key-ind' || type === 'tag' || type === 'anchor',
    );
    let start = prefix?.offset ?? key.range[0];
    while (start > 0 && source[start - 1] === ' ') start--;
    let end = value.range[1];
    if (!root.flow && source[end - 1] !== '\n') {
      const newline = source.indexOf('\n', end);
      end = newline < 0 ? source.length : newline + 1;
    }
    if (start < cursor) throw new Error('Overlapping private ranges');
    text += source.slice(cursor, start);
    removed.push({ offset: text.length, length: end - start });
    blocks.push(source.slice(start, Math.max(end, value.range[2])));
    cursor = end;
    // Private aliases may depend on a public anchor outside these bytes.
    visit(value, {
      Alias() {
        protectedAliases = true;
      },
    });
  }
  text += source.slice(cursor);
  const mapped =
    !root.flow &&
    (!blocks.length || (text !== source && text === stripStudioSourceRanges(source, document)));
  return {
    model,
    visible: mapped ? { snapshot: model, text, removed } : undefined,
    protectedAliases: protectedAliases || (blocks.length > 0 && !mapped),
    metadata: JSON.stringify(blocks),
  };
}
