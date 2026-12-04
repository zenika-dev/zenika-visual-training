import { setup } from 'xstate';

type RebalanceEvent =
  | { type: 'ADD_BROKER' | 'APPROVE' | 'REPLAY' }
  | { type: 'PROPOSAL_READY' | 'MOVES_FINISHED'; run: number };

const rebalance = setup<{ run: number }, RebalanceEvent>({}).extend({
  guards: {
    currentRun: ({ context, event }) => 'run' in event && event.run === context.run,
  },
  actions: {
    calculateProposal: () => undefined,
    moveReplicas: () => undefined,
    resetBrokers: () => undefined,
  },
});

export const rebalanceMachine = rebalance.createMachine({
  context: { run: 0 },
  initial: 'waitingForBroker',
  on: {
    REPLAY: {
      target: '.waitingForBroker',
      actions: [rebalance.assign({ run: ({ context }) => context.run + 1 }), 'resetBrokers'],
    },
  },
  states: {
    waitingForBroker: {
      on: { ADD_BROKER: { target: 'calculating', actions: 'calculateProposal' } },
    },
    calculating: { on: { PROPOSAL_READY: { target: 'proposalReady', guard: 'currentRun' } } },
    proposalReady: { on: { APPROVE: { target: 'movingReplicas', actions: 'moveReplicas' } } },
    movingReplicas: { on: { MOVES_FINISHED: { target: 'balanced', guard: 'currentRun' } } },
    balanced: {},
  },
});
