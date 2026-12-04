import { setup } from 'xstate';

interface FluxContext {
  gitRevision: number;
  sourceRevision: number;
  appliedRevision: number;
}

type FluxEvent =
  | { type: 'COMMIT_REQUESTED' }
  | { type: 'COMMIT_RECEIVED' }
  | { type: 'RECONCILE_REQUESTED' }
  | { type: 'GIT_CHECK_FINISHED' }
  | { type: 'APPLY_FINISHED' };

const flux = setup<FluxContext, FluxEvent>({}).extend({
  guards: {
    hasNewRevision: ({ context }) => context.gitRevision > context.sourceRevision,
  },
  actions: {
    animateCommit: () => undefined,
    showCommitReceived: () => undefined,
    checkGit: () => undefined,
    showNoChanges: () => undefined,
    fetchAndApply: () => undefined,
    showAppliedRevision: () => undefined,
  },
});

export const fluxMachine = flux.createMachine({
  id: 'flux',
  context: { gitRevision: 0, sourceRevision: 0, appliedRevision: 0 },
  initial: 'idle',
  on: {
    COMMIT_REQUESTED: { actions: 'animateCommit' },
    COMMIT_RECEIVED: {
      actions: [
        flux.assign({ gitRevision: ({ context }) => context.gitRevision + 1 }),
        'showCommitReceived',
      ],
    },
  },
  states: {
    // Les demandes de réconciliation sont prises en compte entre deux cycles.
    idle: {
      on: { RECONCILE_REQUESTED: { target: 'checkingGit', actions: 'checkGit' } },
    },
    checkingGit: {
      on: {
        GIT_CHECK_FINISHED: [
          {
            guard: 'hasNewRevision',
            target: 'applying',
            actions: [
              flux.assign({ sourceRevision: ({ context }) => context.gitRevision }),
              'fetchAndApply',
            ],
          },
          { target: 'idle', actions: 'showNoChanges' },
        ],
      },
    },
    applying: {
      on: {
        APPLY_FINISHED: {
          target: 'idle',
          actions: [
            flux.assign({ appliedRevision: ({ context }) => context.sourceRevision }),
            'showAppliedRevision',
          ],
        },
      },
    },
  },
});
