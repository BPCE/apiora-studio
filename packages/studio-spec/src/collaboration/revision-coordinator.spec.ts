import { createHash, randomUUID } from 'node:crypto';
import { expect, it, vi } from 'vitest';
import {
  AccessLost,
  LegacyRecovery,
  RevisionConflict,
  RevisionCoordinator,
  SaveRefused,
} from './revision-coordinator';
import type { RevisionPort } from './revision-coordinator';

const SCOPE = { workspaceId: randomUUID(), projectId: randomUUID() };
const SOURCE =
  '\uFEFFopenapi: 3.1.0\r\n# retain 🚀  \r\ninfo: { title: Orders }\r\nx-apiora-needs: &private { who: Test }\r\npaths: {}\r\n';
const NEXT = SOURCE + '# next\r\n';
const LAST = NEXT + '# final\r\n';

function head(content = SOURCE, revision = 1, projectId: string = SCOPE.projectId) {
  return { content, revision: String(revision), etag: '"' + projectId + ':' + revision + '"' };
}
function barrier() {
  let release = () => {};
  const waiting = new Promise<void>((resolve) => {
    release = resolve;
  });
  return { waiting, release };
}
function setup(source = SOURCE) {
  let current = head(source);
  const read = vi.fn<RevisionPort['read']>(async (scope) =>
    head(current.content, Number(current.revision), scope.projectId),
  );
  const save = vi.fn<RevisionPort['save']>(async (capture) => {
    current = head(capture.content, Number(capture.expectedRevision) + 1, capture.projectId);
    return current;
  });
  const authorize = vi.fn<RevisionPort['authorize']>(async () => {});
  const port: RevisionPort = {
    authorize,
    read,
    save,
    uuid: randomUUID,
    sha256: (text) => createHash('sha256').update(text).digest('hex'),
  };
  const coordinator = new RevisionCoordinator(port);
  return { coordinator, port, save, authorize, read };
}

it('shares a single verified seed and refuses cross-project and prior epoch observations', async () => {
  const { coordinator, read } = setup();
  const rooms = await Promise.all(Array.from({ length: 6 }, () => coordinator.open(SCOPE)));
  expect(new Set(rooms).size).toBe(1);
  expect(read).toHaveBeenCalledTimes(2);
  const room = await coordinator.open(SCOPE);
  expect(room.state.committed).toEqual(head());
  expect(room.state.source).toBe(SOURCE);
  const observation = room.observe();
  for (const scope of [
    { ...SCOPE, workspaceId: randomUUID() },
    { ...SCOPE, projectId: randomUUID() },
  ]) {
    const other = await coordinator.open(scope);
    expect(() => other.submit(observation, NEXT)).toThrow('Foreign');
    await coordinator.close(scope);
  }
  await coordinator.close(SCOPE);
  const next = await coordinator.open(SCOPE);
  expect(next.state.epoch).not.toBe(room.state.epoch);
  expect(() => next.submit(observation, NEXT)).toThrow('Foreign');
  expect(() => room.observe()).toThrow();
  await coordinator.close(SCOPE);
});

it('cancels stale initialization without deleting a successor', async () => {
  const { coordinator, read } = setup();
  const gate = barrier();
  read.mockImplementationOnce(async () => {
    await gate.waiting;
    return head();
  });
  const first = coordinator.open(SCOPE);
  await Promise.resolve();
  const close = coordinator.close(SCOPE);
  const next = await coordinator.open(SCOPE);
  gate.release();
  await expect(first).rejects.toThrow('cancelled');
  await close;
  expect(await coordinator.open(SCOPE)).toBe(next);
  await coordinator.close(SCOPE);
  read.mockResolvedValueOnce(head()).mockResolvedValueOnce(head(NEXT, 2));
  await expect(coordinator.open(SCOPE)).rejects.toThrow(RevisionConflict);
});

it('coalesces a burst and advances only the immutable acknowledged capture', async () => {
  const { coordinator, save, read } = setup();
  const room = await coordinator.open(SCOPE);
  await room.flush();
  expect(save).not.toHaveBeenCalled();
  room.submit(room.observe(), NEXT);
  room.submit(room.observe(), LAST);
  const sent = barrier(),
    allow = barrier(),
    again = barrier(),
    finish = barrier();
  save.mockImplementationOnce(async () => {
    sent.release();
    await allow.waiting;
    return head(LAST, 2);
  });
  save.mockImplementationOnce(async () => {
    again.release();
    await finish.waiting;
    return head(NEXT, 3);
  });
  read.mockResolvedValueOnce(head(LAST, 2)).mockResolvedValueOnce(head(NEXT, 3));
  const flush = room.flush();
  expect(room.status).toBe('pending');
  await sent.waiting;
  expect(room.status).toBe('saving');
  const first = room.state.candidate;
  expect(Object.isFrozen(first)).toBe(true);
  expect(first).toMatchObject({
    ...SCOPE,
    sequence: 2,
    content: LAST,
    expectedRevision: '1',
    etag: head().etag,
    epoch: room.state.epoch,
    contentHash: createHash('sha256').update(LAST).digest('hex'),
  });
  room.submit(room.observe(), NEXT);
  expect(room.flush()).toBe(flush);
  expect(room.state.candidate).toBe(first);
  allow.release();
  await again.waiting;
  expect(room.state.acknowledged).toBe(first);
  expect(room.state.committed.content).toBe(LAST);
  expect(room.state.source).toBe(NEXT);
  expect(room.state.candidate?.expectedRevision).toBe('2');
  finish.release();
  await flush;
  expect(room.status).toBe('clean');
  expect(save).toHaveBeenCalledTimes(2);
  await coordinator.close(SCOPE);
});

it('keeps invalid text and stale intent alternatives out of persistence', async () => {
  const { coordinator, save } = setup();
  const room = await coordinator.open(SCOPE);
  const old = room.observe();
  const broken = SOURCE + 'incomplete: [';
  room.submit(old, broken);
  expect(room.status).toBe('invalid');
  expect(room.lastValidSource).toBe(SOURCE);
  await room.flush();
  room.submit(room.observe(), NEXT);
  const conflict = room.submit(old, LAST, 'structured');
  if (!conflict) throw Error('Missing conflict');
  expect(conflict).toEqual({
    kind: 'intent-conflict',
    base: SOURCE,
    current: NEXT,
    proposed: LAST,
  });
  await room.flush();
  expect(save).not.toHaveBeenCalled();
  room.resolve(conflict, LAST);
  await room.flush();
  expect(room.state.committed.content).toBe(LAST);
  await coordinator.close(SCOPE);
});

it('preserves both branches on combined overflow and supports explicit reduction', async () => {
  const source = SOURCE + '#'.repeat(499999 - SOURCE.length);
  const { coordinator, save } = setup(source);
  const room = await coordinator.open(SCOPE);
  const base = room.observe(),
    peer = room.fork();
  peer.edit(0, 0, ' ');
  room.submit(base, source + 'x');
  const issue = room.accept(base, peer);
  if (!issue) throw Error('Expected refusal');
  expect(issue.kind).toBe('oversized');
  expect(issue.proposed).toBe(peer.source);
  expect(issue.current).toBe(source + 'x');
  await room.flush();
  expect(save).not.toHaveBeenCalled();
  room.resolve(issue, NEXT);
  await room.flush();
  expect(room.state.committed.content).toBe(NEXT);
  peer.destroy();
  await coordinator.close(SCOPE);
});

it('retries exactly the uncertain request before persisting a successor', async () => {
  const { coordinator, save } = setup();
  const room = await coordinator.open(SCOPE);
  room.submit(room.observe(), NEXT);
  save.mockRejectedValueOnce(new Error('Lost acknowledgement'));
  await expect(room.flush()).rejects.toThrow('Lost');
  expect(room.status).toBe('uncertain');
  room.submit(room.observe(), LAST);
  await room.flush();
  expect(save.mock.calls[0]?.[0]).toBe(save.mock.calls[1]?.[0]);
  expect(save.mock.calls[2]?.[0].saveRequestId).not.toBe(save.mock.calls[0]?.[0].saveRequestId);
  expect(room.state.committed).toEqual(head(LAST, 3));
  await coordinator.close(SCOPE);
});

it('does not acknowledge fabricated revision or content and fences a later external head', async () => {
  const { coordinator, save, read } = setup();
  const room = await coordinator.open(SCOPE);
  room.submit(room.observe(), NEXT);
  save.mockResolvedValueOnce(head(NEXT, 3)).mockResolvedValueOnce(head(LAST, 2));
  save.mockResolvedValueOnce(head(NEXT, 2, randomUUID()));
  for (let attempt = 0; attempt < 3; attempt++) {
    await expect(room.flush()).rejects.toThrow('Unverified');
    expect(room.state.acknowledged).toBeUndefined();
    expect(room.state.receipt).toBeUndefined();
    expect(room.state.candidate?.content).toBe(NEXT);
  }
  read.mockResolvedValueOnce(head(LAST, 3));
  await expect(room.flush()).rejects.toThrow(RevisionConflict);
  expect(room.status).toBe('obsolete');
  expect(room.state.source).toBe(NEXT);
  await coordinator.close(SCOPE);
});

it('retains the in-flight capture on release and ignores late success', async () => {
  const { coordinator, save } = setup();
  const room = await coordinator.open(SCOPE);
  const gate = barrier(),
    sent = barrier();
  save.mockImplementationOnce(async () => {
    sent.release();
    await gate.waiting;
    return head(NEXT, 2);
  });
  room.submit(room.observe(), NEXT);
  const pending = room.flush();
  await sent.waiting;
  room.submit(room.observe(), LAST);
  const recovery = await coordinator.close(SCOPE);
  expect(recovery?.candidate?.content).toBe(NEXT);
  expect(recovery?.source).toBe(LAST);
  const reopened = await coordinator.open(SCOPE);
  gate.release();
  await pending;
  expect(reopened.state.committed).toEqual(head());
  expect(reopened.state.receipt).toBeUndefined();
  expect(room.state.receipt).toBeUndefined();
  expect(room.state.acknowledged).toBeUndefined();
  await coordinator.close(SCOPE);
});

it('refuses deferred work after revocation and preserves the unsaved draft', async () => {
  const { coordinator, authorize, save } = setup();
  const room = await coordinator.open(SCOPE);
  room.submit(room.observe(), NEXT);
  authorize.mockRejectedValueOnce(new AccessLost());
  await expect(room.flush()).rejects.toThrow(AccessLost);
  expect(room.status).toBe('access-lost');
  expect(room.state.source).toBe(NEXT);
  expect(save).not.toHaveBeenCalled();
  await coordinator.close(SCOPE);
});

it('keeps refused bytes without a false acknowledgement', async () => {
  const { coordinator, save } = setup();
  const room = await coordinator.open(SCOPE);
  room.submit(room.observe(), NEXT);
  save.mockRejectedValueOnce(new SaveRefused());
  await expect(room.flush()).rejects.toThrow(SaveRefused);
  expect(room.state.issue?.proposed).toBe(NEXT);
  expect(room.state.committed).toEqual(head());
  expect(room.state.acknowledged).toBeUndefined();
  await coordinator.close(SCOPE);
});

it('leaves a complete oversized legacy head available for separate recovery', async () => {
  const source = SOURCE + '#'.repeat(500000);
  const { coordinator, save } = setup(source);
  await expect(coordinator.open(SCOPE)).rejects.toMatchObject({ snapshot: head(source) });
  await expect(coordinator.open(SCOPE)).rejects.toThrow(LegacyRecovery);
  expect(save).not.toHaveBeenCalled();
});

it('cancels a pending capture synchronously before dispatch', async () => {
  const { coordinator, save } = setup();
  const room = await coordinator.open(SCOPE);
  room.submit(room.observe(), NEXT);
  const pending = room.flush();
  const closed = coordinator.close(SCOPE);
  await pending;
  expect((await closed)?.source).toBe(NEXT);
  expect(room.status).toBe('released');
  expect(save).not.toHaveBeenCalled();
});

it('keeps new invalid edits dirty when an older valid request completes', async () => {
  const { coordinator } = setup();
  const room = await coordinator.open(SCOPE);
  room.submit(room.observe(), NEXT, 'structured');
  const pending = room.flush();
  room.submit(room.observe(), NEXT + 'broken: {');
  await pending;
  expect(room.state.acknowledged?.sequence).toBe(1);
  expect(room.state.sequence).toBe(2);
  expect(room.state.committed.content).toBe(NEXT);
  expect(room.lastValidSource).toBe(NEXT);
  expect(room.status).toBe('invalid');
  await coordinator.close(SCOPE);
});

it('accepts a peer delta without saving and rejects independent seeds', async () => {
  const { coordinator, save } = setup();
  const room = await coordinator.open(SCOPE);
  const foreign = { ...SCOPE, projectId: randomUUID() };
  const peer = room.fork(),
    other = (await coordinator.open(foreign)).fork();
  const base = room.observe();
  peer.edit(SOURCE.length, 0, '# remote\n');
  expect(() => room.accept(base, other)).toThrow('Foreign');
  room.accept(base, peer);
  expect(room.state.sequence).toBe(1);
  expect(room.state.source).toBe(peer.source);
  expect(save).not.toHaveBeenCalled();
  peer.destroy();
  other.destroy();
  await coordinator.close(SCOPE);
  await coordinator.close(foreign);
});

it('never promotes a replayed acknowledgement past a newer external revision', async () => {
  const { coordinator, port, read, save } = setup();
  const room = await coordinator.open(SCOPE);
  const external = head(SOURCE + '# REST\r\n', 3);
  room.submit(room.observe(), NEXT);
  save
    .mockRejectedValueOnce(new Error('Lost acknowledgement'))
    .mockResolvedValueOnce(head(NEXT, 2));
  await expect(room.flush()).rejects.toThrow('Lost acknowledgement');
  const capture = room.state.candidate;
  room.submit(room.observe(), LAST);
  read.mockResolvedValue(external);
  await expect(room.flush()).rejects.toThrow(RevisionConflict);
  expect(save).toHaveBeenCalledTimes(2);
  expect(save.mock.calls[1]?.[0]).toBe(capture);
  expect(room.status).toBe('obsolete');
  expect(room.state.acknowledged).toBeUndefined();
  expect(room.state.committed).toEqual(head());
  const recovery = await coordinator.close(SCOPE);
  expect(recovery?.source).toBe(LAST);
  expect(recovery?.receipt).toEqual({ capture, head: head(NEXT, 2) });
  expect(recovery?.observedHead).toEqual(external);
  expect(recovery?.candidate).toBeUndefined();
  const restarted = new RevisionCoordinator(port);
  const restored = await restarted.open(SCOPE);
  expect(restored.state.epoch).not.toBe(recovery?.epoch);
  expect(restored.state.committed).toEqual(external);
  expect(restored.state.source).toBe(external.content);
  await restarted.close(SCOPE);
});

it('does not save equal bytes reached through different accepted histories', async () => {
  const { coordinator, save } = setup();
  const room = await coordinator.open(SCOPE);
  const initial = room.state;
  for (const draft of [NEXT, LAST]) {
    room.submit(room.observe(), draft);
    room.submit(room.observe(), SOURCE);
    await room.flush();
    await room.flush();
  }
  expect(room.state.sequence).toBe(initial.sequence + 4);
  expect(room.state.committed).toEqual(initial.committed);
  expect(room.status).toBe('clean');
  expect(save).not.toHaveBeenCalled();
  await coordinator.close(SCOPE);
});

it('reauthorizes the coalesced successor after the first capture commits', async () => {
  const { coordinator, authorize, save } = setup();
  const room = await coordinator.open(SCOPE);
  room.submit(room.observe(), NEXT);
  const pending = room.flush();
  room.submit(room.observe(), LAST);
  authorize.mockRejectedValueOnce(new AccessLost());
  await expect(pending).rejects.toThrow(AccessLost);
  expect(save).toHaveBeenCalledTimes(1);
  expect(room.status).toBe('access-lost');
  expect(room.state.source).toBe(LAST);
  expect(room.state.committed).toEqual(head(NEXT, 2));
  expect(room.state.acknowledged?.content).toBe(NEXT);
  await coordinator.close(SCOPE);
});

it('retains the verified receipt and retries only the head read before draining newer edits', async () => {
  const { coordinator, read, save, authorize } = setup();
  const room = await coordinator.open(SCOPE);
  room.submit(room.observe(), NEXT);
  read.mockRejectedValueOnce(new Error('Read unavailable'));
  await expect(room.flush()).rejects.toThrow('Read unavailable');
  const receipt = room.state.receipt;
  expect(receipt?.capture).toBe(save.mock.calls[0]?.[0]);
  expect(receipt?.head).toEqual(head(NEXT, 2));
  expect(room.status).toBe('verification-pending');
  expect(room.state.observedHead).toBeUndefined();
  expect(room.state.candidate).toBeUndefined();
  expect(room.state.acknowledged).toBeUndefined();
  expect(room.state.committed).toEqual(head());
  room.submit(room.observe(), LAST);
  await room.flush();
  expect(authorize).toHaveBeenCalledTimes(4);
  expect(save).toHaveBeenCalledTimes(2);
  expect(save.mock.calls[1]?.[0]).toMatchObject({ content: LAST, expectedRevision: '2' });
  expect(room.state.committed).toEqual(head(LAST, 3));
  await coordinator.close(SCOPE);
});

it('preserves the receipt and complete draft when read recovery loses authorization', async () => {
  const { coordinator, read, save, authorize } = setup();
  const room = await coordinator.open(SCOPE);
  room.submit(room.observe(), NEXT);
  read.mockRejectedValueOnce(new Error('Read unavailable'));
  await expect(room.flush()).rejects.toThrow('Read unavailable');
  room.submit(room.observe(), LAST);
  const reads = read.mock.calls.length;
  authorize.mockRejectedValueOnce(new AccessLost());
  await expect(room.flush()).rejects.toThrow(AccessLost);
  expect(read).toHaveBeenCalledTimes(reads);
  expect(save).toHaveBeenCalledTimes(1);
  const retained = await coordinator.close(SCOPE);
  expect(retained?.receipt?.head).toEqual(head(NEXT, 2));
  expect(retained?.source).toBe(LAST);
  expect(retained?.status).toBe('access-lost');
});
