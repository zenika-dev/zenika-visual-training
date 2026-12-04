import { deepEqual, equal } from 'node:assert/strict';
import { test } from 'node:test';
import { initialTransition, transition } from 'xstate';
import { fluxMachine } from './flux-machine.ts';

await test('un commit reçu pendant l’application reste à réconcilier', () => {
  const [idle] = initialTransition(fluxMachine);
  const [committed] = transition(fluxMachine, idle, { type: 'COMMIT_RECEIVED' });
  const [checking] = transition(fluxMachine, committed, { type: 'RECONCILE_REQUESTED' });
  const [applying] = transition(fluxMachine, checking, { type: 'GIT_CHECK_FINISHED' });
  equal(applying.value, 'applying');
  equal(applying.context.appliedRevision, 0);

  const [newCommit] = transition(fluxMachine, applying, { type: 'COMMIT_RECEIVED' });
  const [busy, effects] = transition(fluxMachine, newCommit, { type: 'RECONCILE_REQUESTED' });
  equal(busy.value, 'applying');
  deepEqual(effects, []);

  const [applied] = transition(fluxMachine, busy, { type: 'APPLY_FINISHED' });
  equal(applied.value, 'idle');
  deepEqual(applied.context, { gitRevision: 2, sourceRevision: 1, appliedRevision: 1 });

  const [nextCheck] = transition(fluxMachine, applied, { type: 'RECONCILE_REQUESTED' });
  const [nextApply] = transition(fluxMachine, nextCheck, { type: 'GIT_CHECK_FINISHED' });
  const [nextApplied] = transition(fluxMachine, nextApply, { type: 'APPLY_FINISHED' });
  deepEqual(nextApplied.context, { gitRevision: 2, sourceRevision: 2, appliedRevision: 2 });
});

await test('une réconciliation sans nouvelle révision retourne en attente', () => {
  const [idle] = initialTransition(fluxMachine);
  const [checking] = transition(fluxMachine, idle, { type: 'RECONCILE_REQUESTED' });
  const [checked, effects] = transition(fluxMachine, checking, { type: 'GIT_CHECK_FINISHED' });
  equal(checked.value, 'idle');
  deepEqual(checked.context, idle.context);
  deepEqual(
    effects.map((effect) => effect.type),
    ['showNoChanges'],
  );
});
