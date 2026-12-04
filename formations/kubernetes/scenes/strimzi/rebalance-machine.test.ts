import { equal } from 'node:assert/strict';
import { test } from 'node:test';
import { initialTransition, transition } from 'xstate';
import { rebalanceMachine } from './rebalance-machine.ts';

await test('la proposition du cycle précédent ne peut pas être approuvée après Rejouer', () => {
  const [waiting] = initialTransition(rebalanceMachine);
  const [calculating] = transition(rebalanceMachine, waiting, { type: 'ADD_BROKER' });
  const [replayed] = transition(rebalanceMachine, calculating, { type: 'REPLAY' });
  const [calculatingAgain] = transition(rebalanceMachine, replayed, { type: 'ADD_BROKER' });
  const [stale] = transition(rebalanceMachine, calculatingAgain, {
    type: 'PROPOSAL_READY',
    run: 0,
  });
  const [ignored] = transition(rebalanceMachine, stale, { type: 'APPROVE' });
  equal(ignored.value, 'calculating');

  const [ready] = transition(rebalanceMachine, ignored, { type: 'PROPOSAL_READY', run: 1 });
  const [moving] = transition(rebalanceMachine, ready, { type: 'APPROVE' });
  const [balanced] = transition(rebalanceMachine, moving, { type: 'MOVES_FINISHED', run: 1 });
  equal(balanced.value, 'balanced');
});
