import { isOpenApiStudioContentTooLarge } from '@apiora/contracts';
import { WorkingDocument } from './document';
import type { Intent } from './document';
import { changedText } from './source-edits';

type Scope = Readonly<{ workspaceId: string; projectId: string }>;
type Head = Readonly<{ content: string; revision: string; etag: string }>;
export type Capture = Scope &
  Readonly<{
    epoch: string;
    sequence: number;
    content: string;
    contentHash: string;
    expectedRevision: string;
    etag: string;
    saveRequestId: string;
  }>;

// Bound to a trusted server context. Never accept these capabilities from an editor.
export interface RevisionPort {
  authorize(scope: Scope): Promise<void>;
  read(scope: Scope): Promise<Head>;
  save(capture: Capture): Promise<Head>;
  sha256(source: string): string;
  uuid(): string;
}

export class AccessLost extends Error {}
export class RevisionConflict extends Error {}
export class SaveRefused extends Error {}

export class LegacyRecovery extends Error {
  constructor(readonly snapshot: Head) {
    super('Reduce the existing source through the legacy recovery path before opening a room');
  }
}

function verify(scope: Scope, head: Head) {
  if (
    !/^[1-9]\d*$/.test(head.revision) ||
    head.etag !== '"' + scope.projectId + ':' + head.revision + '"'
  )
    throw new Error('Unverified revision');
  return Object.freeze({ ...head });
}

type DraftIssue = Readonly<{
  kind: 'oversized' | 'intent-conflict' | 'refused';
  proposed: string;
  current: string;
  base: string;
}>;
type Receipt = Readonly<{ capture: Capture; head: Head }>;
type Status =
  | 'verifying'
  | 'verification-pending'
  | 'idle'
  | 'pending'
  | 'saving'
  | 'uncertain'
  | 'obsolete'
  | 'access-lost'
  | 'released';

// No timers. The caller requests a flush at the existing session save boundary.
class RevisionRoom {
  private readonly document: WorkingDocument;
  private activity: Status = 'idle';
  private head: Head;
  private acknowledged?: Capture;
  private receipt?: Receipt;
  private observedHead?: Head;
  private candidate?: Capture;
  private flight?: Promise<void>;
  private issue?: DraftIssue;
  private sequence = 0;
  private releasedSource?: string;

  constructor(
    private readonly port: RevisionPort,
    private readonly scope: Scope,
    head: Head,
  ) {
    this.head = verify(scope, head);
    this.observedHead = this.head;
    if (isOpenApiStudioContentTooLarge(head.content)) throw new LegacyRecovery(this.head);
    this.document = WorkingDocument.seed(
      { epoch: port.uuid(), revision: head.revision },
      head.content,
    );
    void this.document.projection;
  }

  get status() {
    if (this.activity !== 'idle') return this.activity;
    if (this.issue) return this.issue.kind;
    if (!this.document.projection) return 'invalid';
    return this.document.source === this.head.content ? 'clean' : 'dirty';
  }

  get state() {
    return Object.freeze({
      epoch: this.document.epoch,
      sequence: this.sequence,
      source: this.releasedSource ?? this.document.source,
      committed: this.head,
      observedHead: this.observedHead,
      receipt: this.receipt,
      candidate: this.candidate,
      acknowledged: this.acknowledged,
      issue: this.issue,
      status: this.status,
    });
  }

  get lastValidSource() {
    this.requireActive();
    return this.document.lastValid?.source;
  }

  private requireActive() {
    if (this.releasedSource !== undefined) throw new Error('Obsolete room');
  }

  observe() {
    this.requireActive();
    return Object.freeze(this.document.observe());
  }

  private refuse(kind: DraftIssue['kind'], proposed: string, base: string) {
    this.issue = Object.freeze({ kind, proposed, current: this.document.source, base });
    return this.issue;
  }

  fork() {
    this.requireActive();
    return this.document.fork();
  }

  // Server-created replicas only. Refusal belongs to the proposing session.
  acceptSplice(base: Intent['base'], peer: WorkingDocument) {
    this.requireActive();
    if (this.issue) return 'conflict';
    const result = this.document.reconcile(base, peer, true);
    if (result.status === 'accepted') this.sequence++;
    return result.status;
  }

  accept(base: Intent['base'], peer: WorkingDocument) {
    this.requireActive();
    if (this.issue) throw new Error('Resolve the retained draft first');
    const before = this.document.version;
    const result = this.document.reconcile(base, peer);
    if (result.status === 'conflict')
      return this.refuse('intent-conflict', peer.source, base.source);
    if (result.status === 'oversized') return this.refuse('oversized', peer.source, base.source);
    if (result.status === 'quarantined' || result.status === 'dependency')
      return this.refuse('refused', peer.source, base.source);
    if (before !== this.document.version) {
      this.sequence++;
      void this.document.projection;
    }
    return;
  }

  // The trusted owner submits full-source proposals. Never merge foreign histories.
  submit(base: Intent['base'], proposed: string, mode: 'text' | 'structured' = 'text') {
    this.requireActive();
    if (this.issue) throw new Error('Resolve the retained draft first');
    const current = this.observe();
    if (base.owner !== current.owner || base.identity !== current.identity)
      throw new Error('Foreign observation');
    if (base.version !== current.version || base.source !== current.source)
      return this.refuse('intent-conflict', proposed, base.source);
    if (isOpenApiStudioContentTooLarge(proposed))
      return this.refuse('oversized', proposed, base.source);
    if (/[\uD800-\uDFFF]/u.test(proposed)) return this.refuse('refused', proposed, base.source);
    if (proposed === current.source) return;
    if (mode === 'structured') {
      const result = this.document.apply({ base, proposed });
      if (result.status !== 'applied') return this.refuse('refused', proposed, base.source);
    } else {
      const change = changedText(current.source, proposed);
      this.document.edit(change.offset, change.before.length, change.after);
    }
    this.sequence++;
    void this.document.projection;
    return;
  }

  resolve(issue: DraftIssue, source: string) {
    this.requireActive();
    if (issue !== this.issue || !issue) throw new Error('Stale resolution');
    this.issue = undefined;
    return this.submit(this.observe(), source);
  }

  release(reason: 'obsolete' | 'access-lost' | 'released' = 'released') {
    if (this.releasedSource !== undefined) return;
    this.releasedSource = this.document.source;
    this.activity = reason;
    this.document.destroy();
  }

  get awaitingVerification() {
    return this.receipt !== undefined && this.receipt.capture !== this.acknowledged;
  }

  async refresh() {
    this.requireActive();
    if (this.candidate || this.awaitingVerification)
      throw new Error('Resolve the current save first');
    const observed = this.head;
    try {
      await this.port.authorize(this.scope);
      const head = verify(this.scope, await this.port.read(this.scope));
      this.requireActive();
      if (this.head !== observed || this.candidate || this.awaitingVerification) return;
      this.observedHead = head;
      if (head.etag !== observed.etag || head.content !== observed.content)
        this.release('obsolete');
    } catch (error) {
      if (error instanceof AccessLost) this.release('access-lost');
      throw error;
    }
  }

  flush() {
    this.requireActive();
    if (this.flight) return this.flight;
    this.flight = this.drain().finally(() => {
      this.flight = undefined;
    });
    return this.flight;
  }

  private async drain() {
    while (this.releasedSource === undefined) {
      if (!this.candidate && !this.awaitingVerification) {
        if (this.status !== 'dirty') return;
        const content = this.document.source;
        this.candidate = Object.freeze({
          ...this.scope,
          epoch: this.document.epoch,
          sequence: this.sequence,
          content,
          contentHash: this.port.sha256(content),
          expectedRevision: this.head.revision,
          etag: this.head.etag,
          saveRequestId: this.port.uuid(),
        });
      }
      const capture = this.candidate;
      this.activity = 'pending';
      try {
        await this.port.authorize(this.scope);
        if (this.releasedSource !== undefined) return;
        if (capture) {
          if (isOpenApiStudioContentTooLarge(capture.content)) throw new SaveRefused();
          this.activity = 'saving';
          this.observedHead = undefined;
          const ack = verify(this.scope, await this.port.save(capture));
          if (this.releasedSource !== undefined) return;
          if (
            ack.content !== capture.content ||
            BigInt(ack.revision) !== BigInt(capture.expectedRevision) + 1n
          )
            throw new Error('Unverified acknowledgement');
          // A replay proves this capture committed, even if it is no longer current.
          this.receipt = Object.freeze({ capture, head: ack });
          this.candidate = undefined;
        }
        const receipt = this.receipt;
        if (!receipt) throw new Error('Missing receipt');
        this.activity = 'verifying';
        const current = verify(this.scope, await this.port.read(this.scope));
        if (this.releasedSource !== undefined) return;
        this.observedHead = current;
        if (current.etag !== receipt.head.etag || current.content !== receipt.capture.content)
          throw new RevisionConflict();
        this.head = current;
        this.acknowledged = receipt.capture;
        this.activity = 'idle';
      } catch (error) {
        if (this.releasedSource !== undefined) return;
        if (error instanceof AccessLost) this.release('access-lost');
        else if (error instanceof RevisionConflict) this.release('obsolete');
        else if (this.awaitingVerification) this.activity = 'verification-pending';
        else if (error instanceof SaveRefused && capture) {
          this.activity = 'idle';
          this.candidate = undefined;
          if (!this.issue) this.refuse('refused', capture.content, this.head.content);
        } else this.activity = 'uncertain';
        throw error;
      }
    }
  }
}

function key(scope: Scope) {
  return JSON.stringify([scope.workspaceId, scope.projectId]);
}

export class RevisionCoordinator {
  private readonly rooms = new Map<string, RevisionRoom | Promise<RevisionRoom>>();

  constructor(private readonly port: RevisionPort) {}

  async open(input: Scope) {
    const scope = Object.freeze({ workspaceId: input.workspaceId, projectId: input.projectId });
    const id = key(scope);
    const existing = this.rooms.get(id);
    if (existing) {
      if (!(existing instanceof RevisionRoom)) return existing;
      const room = existing;
      if (room.state.candidate || room.awaitingVerification) {
        try {
          await this.port.authorize(scope);
        } catch (error) {
          if (error instanceof AccessLost) room.release('access-lost');
          throw error;
        }
      } else await room.refresh();
      if (
        this.rooms.get(id) !== existing ||
        ['obsolete', 'access-lost', 'released'].includes(room.status)
      )
        throw new Error('Reopen the obsolete room explicitly');
      return room;
    }

    const opening = this.initialize(scope).then((room) => {
      if (this.rooms.get(id) !== opening) {
        room.release();
        throw new Error('Initialization cancelled');
      }
      this.rooms.set(id, room);
      return room;
    });
    this.rooms.set(id, opening);
    try {
      return await opening;
    } finally {
      if (this.rooms.get(id) === opening) this.rooms.delete(id);
    }
  }

  private async initialize(scope: Scope) {
    await this.port.authorize(scope);
    const head = verify(scope, await this.port.read(scope));
    const current = verify(scope, await this.port.read(scope));
    if (head.etag !== current.etag || head.content !== current.content)
      throw new RevisionConflict();
    return new RevisionRoom(this.port, scope, current);
  }

  async close(scope: Scope) {
    const id = key(scope);
    const opening = this.rooms.get(id);
    this.rooms.delete(id);
    if (opening instanceof RevisionRoom) {
      opening.release();
      return opening.state;
    }
    // A pending initialization cannot register after this synchronous deletion.
    return undefined;
  }
}
