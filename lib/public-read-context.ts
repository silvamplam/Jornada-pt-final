// The admin client is also imported by middleware. Only the server renderer
// installs the request-local lookup. No signal is ever assigned globally.
export type PublicReadContext = { signal: AbortSignal; unavailable: boolean; denied: boolean };
let lookup: (() => PublicReadContext | undefined) | undefined;
export function registerPublicReader(get: () => PublicReadContext | undefined) {
  lookup = get;
}
export function currentPublicReader() { return lookup?.(); }
