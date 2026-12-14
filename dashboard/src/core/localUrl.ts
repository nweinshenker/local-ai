// Every address the dashboard calls goes through here, so nothing leaves this Mac.

const ALLOWED_HOSTS = new Set(['127.0.0.1', 'localhost']);

export function assertLocalHost(host: string): void {
  if (!ALLOWED_HOSTS.has(host)) {
    throw new Error(`Only 127.0.0.1 or localhost are allowed, not "${host}".`);
  }
}

export function assertPort(port: number): void {
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error(`Port must be a whole number from 1 to 65535, not "${port}".`);
  }
}

export function localUrl(host: string, port: number, path: string): string {
  assertLocalHost(host);
  assertPort(port);
  if (!path.startsWith('/') || path.startsWith('//')) {
    throw new Error(`Path must start with a single "/", not "${path}".`);
  }
  const url = new URL(`http://${host}:${port}${path}`);
  if (!ALLOWED_HOSTS.has(url.hostname)) throw new Error('Address left this computer.');
  return url.toString();
}
