import net from 'node:net';

/**
 * Keeps every local server on this computer only. Remotion probes free ports by listening briefly on
 * the wildcard addresses ("::", "0.0.0.0"); on Windows that makes the firewall ask the user whether
 * Node.js may use public and private networks. Nothing here needs the network, so wildcard hosts
 * are mapped to loopback, which never triggers that prompt.
 */
export function loopbackHost(host: unknown): unknown {
  if (host === '::' || host === '0.0.0.0' || host === '' || host === undefined) return host === '::' ? '::1' : '127.0.0.1';
  return host;
}

let installed = false;

export function keepServersLocal(): void {
  if (installed) return;
  installed = true;
  const original = net.Server.prototype.listen;
  net.Server.prototype.listen = function patchedListen(this: net.Server, ...args: unknown[]) {
    const first = args[0];
    if (first && typeof first === 'object' && !Array.isArray(first) && !('fd' in (first as object)) && !('path' in (first as object))) {
      args[0] = { ...(first as net.ListenOptions), host: loopbackHost((first as net.ListenOptions).host) as string };
    } else if (typeof first === 'number' || (typeof first === 'string' && /^\d+$/.test(first))) {
      // listen(port[, host][, backlog][, cb])
      if (typeof args[1] === 'string' || args[1] === undefined || typeof args[1] === 'function') {
        if (typeof args[1] === 'string') args[1] = loopbackHost(args[1]);
        else args.splice(1, 0, '127.0.0.1');
      }
    }
    return (original as (...a: unknown[]) => net.Server).apply(this, args);
  } as typeof net.Server.prototype.listen;
}
