import type {
  BlobHash,
  EntityID,
  FactEnvelope,
  FactID,
  Result,
  ScopeID,
  StreamName,
  StreamOffset,
  VersionHash,
} from '@pepys/kit';

export interface JobDefinition<Value, Output> {
  name: string;
  version: JobVersion;
  resultStream: StreamName;
  trigger: TriggerRule<Value>;
  run: (input: JobInput<Value>, ports: JobPorts) => Promise<Result<Output, { reason: string }>>;
}

export interface JobVersion {
  job: string;
  version: VersionHash;
  scoreThreshold: number | null;
  modelCallsPerInput: number;
}

export interface TriggerRule<Value> {
  table: string;
  matches: (change: TriggerChange<Value>) => boolean;
  toScope: (change: TriggerChange<Value>) => ScopeID;
}

export interface TriggerChange<Value> {
  key: string;
  value: Value;
}

export interface JobInput<Value> {
  scope: ScopeID;
  entity: EntityID;
  value: Value;
  inputHash: string;
}

interface JobBlobStore {
  write: (bytes: Uint8Array) => Promise<Result<BlobHash, { reason: 'unavailable' }>>;
  read: (hash: BlobHash) => Promise<Result<Uint8Array, { reason: 'missing' | 'unavailable' }>>;
}

// Fact `i` of an acknowledged write has the offset `firstOffset + i`. `unknown` means the reply
// was lost, so the result is stored whole or not at all.
type WriteResultOutcome =
  | { kind: 'acknowledged'; firstOffset: StreamOffset; count: number }
  | { kind: 'rejected'; reason: 'tail-mismatch' | 'unknown-stream' | 'too-large' }
  | { kind: 'rejected'; reason: 'invalid-envelope'; index: number }
  | { kind: 'unknown' };

export interface JobPorts {
  blobs: JobBlobStore;
  writeResult: (fact: FactEnvelope<JobResult<unknown>>) => Promise<WriteResultOutcome>;
  hasResult: (id: FactID) => Promise<boolean>;
}

export interface JobResult<Output> {
  job: string;
  version: VersionHash;
  inputHash: string;
  output: Output;
}

export type JobOutcome =
  | { kind: 'written'; fact: FactID }
  | { kind: 'skipped'; fact: FactID }
  | { kind: 'failed'; reason: string; retryAfterMs: number | null };

export type JobFactVisibility = (fact: JobFactVersion) => boolean;

export interface JobFactVersion {
  job: string;
  version: VersionHash;
}
