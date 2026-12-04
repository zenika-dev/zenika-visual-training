import { setup } from 'xstate';

interface InitContext {
  dbAvailable: boolean;
  attempt: number;
}

type InitEvent =
  | { type: 'TICK' }
  | { type: 'TOGGLE_DATABASE' }
  | { type: 'PROBE_SUCCEEDED' | 'PROBE_FAILED' | 'MIGRATIONS_FINISHED'; attempt: number };

const init = setup<InitContext, InitEvent>({}).extend({
  guards: {
    currentAttempt: ({ context, event }) => 'attempt' in event && event.attempt === context.attempt,
  },
  actions: {
    probeDatabase: () => undefined,
    runMigrations: () => undefined,
    markDatabaseReady: () => undefined,
    markApplicationReady: () => undefined,
  },
});

export const initMachine = init.createMachine({
  initial: 'waitingForDatabase',
  context: { dbAvailable: true, attempt: 0 },
  on: {
    TOGGLE_DATABASE: {
      target: '.waitingForDatabase',
      actions: init.assign({ dbAvailable: ({ context }) => !context.dbAvailable }),
    },
  },
  states: {
    waitingForDatabase: {
      on: {
        TICK: {
          target: 'probing',
          actions: [
            init.assign({ attempt: ({ context }) => context.attempt + 1 }),
            'probeDatabase',
          ],
        },
      },
    },
    probing: {
      on: {
        PROBE_SUCCEEDED: {
          guard: 'currentAttempt',
          target: 'readyToMigrate',
          actions: 'markDatabaseReady',
        },
        PROBE_FAILED: { guard: 'currentAttempt', target: 'waitingForDatabase' },
      },
    },
    readyToMigrate: { on: { TICK: { target: 'migrating', actions: 'runMigrations' } } },
    migrating: {
      on: {
        MIGRATIONS_FINISHED: {
          guard: 'currentAttempt',
          target: 'running',
          actions: 'markApplicationReady',
        },
      },
    },
    running: {},
  },
});
