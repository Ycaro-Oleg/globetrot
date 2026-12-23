/**
 * The typed `/v1` client (`@globetrot/api-client`) with the session's bearer token on every call (ADR-0039).
 * A `401` means the session ended (signed out elsewhere, password reset): `onUnauthenticated` signs the app out.
 */
import { createApiClient, type ApiClient } from '@globetrot/api-client';
import { API_ORIGIN } from './env';

export function createAppApi(
  getToken: () => string | null,
  onUnauthenticated: () => void,
  origin: string = API_ORIGIN,
): ApiClient {
  return createApiClient({
    baseUrl: origin,
    fetch: async (request) => {
      const token = getToken();
      const headers = new Headers(request.headers);
      if (token) headers.set('authorization', `Bearer ${token}`);
      const response = await fetch(new Request(request, { headers, credentials: 'omit' }));
      // A late answer to a token already replaced says nothing about the session there is now.
      if (response.status === 401 && token && token === getToken()) onUnauthenticated();
      return response;
    },
  });
}

/** A problem+json body's stable `code`, when there is one. */
export function problemCode(error: unknown): string | undefined {
  return typeof error === 'object' && error !== null && 'code' in error
    ? String((error as { code: unknown }).code)
    : undefined;
}
