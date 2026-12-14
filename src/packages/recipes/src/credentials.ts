/**
 * Removes the user name and password from every address in a text, as in https://user:password@host.
 * Expects addresses as `URL.href` writes them, which encodes spaces and quotes but not apostrophes.
 */
export function withoutCredentials(text: string): string {
  return text.replace(/(https?:\/\/)[^\s/?#"]*@/gi, '$1');
}

/** True if a password was probably cut short by a character that ends it, as in http://user:12/34@host. */
export function hasAtSignAfterHost(url: URL): boolean {
  return (url.pathname + url.search + url.hash).includes('@');
}
