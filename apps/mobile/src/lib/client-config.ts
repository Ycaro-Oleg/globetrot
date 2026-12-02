/** What this deployment switched on, from the web's public `GET /client-config` (ADR-0039). */
import { useQuery } from '@tanstack/react-query';
import { API_ORIGIN } from './env';

export interface ClientConfig {
  readonly version: number;
  readonly features: {
    readonly pip: boolean;
    readonly community: boolean;
    readonly interestList: boolean;
  };
  readonly partners: {
    readonly getYourGuide: string | null;
    readonly booking: string | null;
    readonly insurance: string | null;
    readonly esim: string | null;
  };
}

/** Everything off until the server says otherwise. */
export const FALLBACK_CONFIG: ClientConfig = {
  version: 1,
  features: { pip: false, community: false, interestList: false },
  partners: { getYourGuide: null, booking: null, insurance: null, esim: null },
};

export async function fetchClientConfig(origin: string = API_ORIGIN): Promise<ClientConfig> {
  const response = await fetch(`${origin}/client-config`, { credentials: 'omit' });
  if (!response.ok) return FALLBACK_CONFIG;
  return (await response.json()) as ClientConfig;
}

export function useClientConfig(): ClientConfig {
  const { data } = useQuery({
    queryKey: ['client-config'],
    queryFn: () => fetchClientConfig(),
    staleTime: 5 * 60_000,
  });
  return data ?? FALLBACK_CONFIG;
}
