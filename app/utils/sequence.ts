import type { Tone } from '@zenika-visual-training/engine/types';

export type SequenceZone = 'external' | 'client' | 'server' | 'identity' | 'delivery';

export interface SequenceParticipant {
  key: string;
  label: string;
  model: string;
  color: string;
  zone: SequenceZone;
  initial: { title: string; lines: readonly string[] };
}

export interface SequenceMessage {
  from: SequenceParticipant;
  to: SequenceParticipant;
  label: string;
  section?: string;
  illustration?: string;
  tone?: Tone;
  notes: readonly { participant: SequenceParticipant; lines: readonly string[] }[];
}

export interface SequenceAttempt {
  messages: readonly SequenceMessage[];
  outcome: readonly [string, Tone];
}

export interface SequenceScenario extends SequenceAttempt {
  label: string;
  participants: readonly SequenceParticipant[];
  authentication?: readonly SequenceMessage[];
  rejection?: SequenceAttempt;
}

export interface Sequence {
  scenarios: readonly [SequenceScenario, ...SequenceScenario[]];
}

export type CourseSequences = Readonly<Record<string, Readonly<Record<string, Sequence>>>>;
