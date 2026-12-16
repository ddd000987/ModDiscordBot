import type { StoreErrorCode } from '../../shared/types.ts';

export class StoreError extends Error {
  readonly code: StoreErrorCode;
  readonly dependents?: string[];

  constructor(code: StoreErrorCode, message: string, options?: { dependents?: string[]; cause?: unknown }) {
    super(message, options?.cause ? { cause: options.cause } : undefined);
    this.name = 'StoreError';
    this.code = code;
    this.dependents = options?.dependents;
  }
}
