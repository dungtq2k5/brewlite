import {
  isGrpcServiceError,
  readErrorCode,
  readErrorDetails,
  rpcError,
} from '@brewlite/nest-common';
import { ERRORS, GrpcStatus, type ErrorCode } from '@brewlite/contracts';

/**
 * Rebuilds a catalog refusal as ordering's own `rpcError`, so the code and details cross
 * the second hop (catalog → ordering → gateway) unchanged — a fresh `Metadata` object,
 * not the original relayed as-is. Catalog unreachable or too slow becomes BrewLite's own
 * `UPSTREAM_UNAVAILABLE` (503) / `UPSTREAM_TIMEOUT` (504): relayed raw, Nest's RPC filter would
 * turn it into a generic internal error, a 500 at the gateway. Anything else is rethrown as-is
 * (a bug). A caller that must act on the raw status (`placeOrder`'s `ReleaseStock` on a deadline)
 * reads it before calling this.
 */
export function rethrowCatalogError(error: unknown): never {
  if (isGrpcServiceError(error)) {
    const code = readErrorCode(error);
    const build = rpcError as (code: ErrorCode, details?: unknown) => Error;
    if (code !== undefined && code in ERRORS) {
      throw build(code as ErrorCode, readErrorDetails(error));
    }
    if (error.code === GrpcStatus.UNAVAILABLE) throw build('UPSTREAM_UNAVAILABLE');
    if (error.code === GrpcStatus.DEADLINE_EXCEEDED) throw build('UPSTREAM_TIMEOUT');
  }
  throw error;
}
