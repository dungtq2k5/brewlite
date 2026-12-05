/**
 * The client's error class, for specs that mock `@brewlite/api-client` whole: its real entry
 * imports `server-only`, which Node (not Vite's alias) resolves for a workspace package.
 */
export class ApiClientError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    readonly details: unknown,
    readonly requestId: string | undefined,
  ) {
    super(`${status} ${code}`);
  }
}
