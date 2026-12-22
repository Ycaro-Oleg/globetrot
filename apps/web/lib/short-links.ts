/** The campaign tags a visit counts with when it starts at a short address that carries none itself. */
export interface ShortLinkTags {
  readonly source: string;
  readonly medium: string;
  readonly campaign: string;
}

const SHORT_LINKS: ReadonlyMap<string, ShortLinkTags> = new Map([
  // Replies to people on X (app/viajar).
  ['/viajar', { source: 'x', medium: 'resposta', campaign: 'organico' }],
]);

export function shortLinkTags(pathname: string): ShortLinkTags | undefined {
  return SHORT_LINKS.get(pathname);
}
