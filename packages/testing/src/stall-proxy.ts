import { createConnection, createServer, type Server, type Socket } from "node:net";

export interface StallProxy {
  port: number;
  /** Las conexiones establecidas dejan de pasar bytes pero siguen abiertas; las conexiones hechas después funcionan con normalidad. */
  stallOpenConnections(): void;
  close(): Promise<void>;
}

/** Un proxy TCP que reproduce a un par que se queda callado sin cerrar el socket. */
export async function stallProxy(target: { host: string; port: number }): Promise<StallProxy> {
  const open = new Set<{ client: Socket; upstream: Socket; stalled: boolean }>();
  const server: Server = createServer((client) => {
    const upstream = createConnection(target);
    const pair = { client, upstream, stalled: false };
    open.add(pair);
    client.on("data", (chunk) => pair.stalled || upstream.write(chunk));
    upstream.on("data", (chunk) => pair.stalled || client.write(chunk));
    const drop = () => {
      open.delete(pair);
      client.destroy();
      upstream.destroy();
    };
    client.on("close", drop).on("error", drop);
    upstream.on("close", drop).on("error", drop);
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("proxy has no port");
  return {
    port: address.port,
    stallOpenConnections: () => {
      for (const pair of open) pair.stalled = true;
    },
    close: () => {
      for (const pair of open) {
        pair.client.destroy();
        pair.upstream.destroy();
      }
      return new Promise((resolve) => server.close(() => resolve()));
    },
  };
}
