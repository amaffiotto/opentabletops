/** Returns true when `pathname` matches a valid app entrypoint rather than a 404 route. */
export function isKnownAppPath(pathname: string): boolean {
  const normalized = pathname.trim() || '/';
  return normalized === '/' || normalized === '/index.html';
}
