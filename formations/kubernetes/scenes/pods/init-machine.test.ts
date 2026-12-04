import { equal } from 'node:assert/strict';
import { test } from 'node:test';
import { initialTransition, transition } from 'xstate';
import { initMachine } from './init-machine.ts';

await test('le résultat des migrations précédentes est ignoré après une panne', () => {
  const [waiting] = initialTransition(initMachine);
  const [probing] = transition(initMachine, waiting, { type: 'TICK' });
  const [ready] = transition(initMachine, probing, { type: 'PROBE_SUCCEEDED', attempt: 1 });
  const [migrating] = transition(initMachine, ready, { type: 'TICK' });
  const [offline] = transition(initMachine, migrating, { type: 'TOGGLE_DATABASE' });
  const [online] = transition(initMachine, offline, { type: 'TOGGLE_DATABASE' });
  const [probingAgain] = transition(initMachine, online, { type: 'TICK' });
  const [readyAgain] = transition(initMachine, probingAgain, {
    type: 'PROBE_SUCCEEDED',
    attempt: 2,
  });
  const [migratingAgain] = transition(initMachine, readyAgain, { type: 'TICK' });

  const [stale] = transition(initMachine, migratingAgain, {
    type: 'MIGRATIONS_FINISHED',
    attempt: 1,
  });
  equal(stale.value, 'migrating');
  const [current] = transition(initMachine, stale, { type: 'MIGRATIONS_FINISHED', attempt: 2 });
  equal(current.value, 'running');
});
