import { Metadata, type ServiceError } from '@grpc/grpc-js';
import { GrpcStatus } from '@brewlite/contracts';
import { localErrorCode } from '@brewlite/nest-common';
import { describe, expect, it } from 'vitest';
import { rethrowCatalogError } from './catalog-errors.js';

function grpcError(code: number, blCode?: string): ServiceError {
  const metadata = new Metadata();
  if (blCode) metadata.set('bl-error-code', blCode);
  return Object.assign(new Error(`grpc ${code}`), { code, details: '', metadata }) as ServiceError;
}

function caught(error: unknown): unknown {
  try {
    rethrowCatalogError(error);
  } catch (e) {
    return e;
  }
  throw new Error('rethrowCatalogError returned');
}

const blCodeOf = localErrorCode;

describe('rethrowCatalogError', () => {
  it('catalog unreachable becomes UPSTREAM_UNAVAILABLE, too slow UPSTREAM_TIMEOUT', () => {
    expect(blCodeOf(caught(grpcError(GrpcStatus.UNAVAILABLE)))).toBe('UPSTREAM_UNAVAILABLE');
    expect(blCodeOf(caught(grpcError(GrpcStatus.DEADLINE_EXCEEDED)))).toBe('UPSTREAM_TIMEOUT');
  });

  it('a catalog refusal keeps its own code', () => {
    expect(blCodeOf(caught(grpcError(GrpcStatus.ABORTED, 'STOCK_CONTENDED')))).toBe(
      'STOCK_CONTENDED',
    );
  });

  it('any other status, or a non-gRPC error, is rethrown as it is', () => {
    const internal = grpcError(GrpcStatus.INTERNAL);
    expect(caught(internal)).toBe(internal);
    const bug = new TypeError('boom');
    expect(caught(bug)).toBe(bug);
  });
});
