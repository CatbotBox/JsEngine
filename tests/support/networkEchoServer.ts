import {DEFAULT_NETWORK_LINK_SETTINGS, NetworkLink, NetworkLinkState} from "../../src/engine/network";
import type {NetworkLinkSettings, NetworkServerTransport} from "../../src/engine/network";
import {BunWebSocketServerTransport, NodeWebSocketServerTransport} from "../../src/hosts/server";

const ANY_FREE_PORT = 0;
const HOSTNAME_ARGUMENT_INDEX = 2;
const TRANSPORT_ARGUMENT_INDEX = 3;
const BUN_TRANSPORT = "bun";
const PING_INTERVAL_MS = 50;
const UPDATE_INTERVAL_MS = 5;
const ECHO_LINK_SETTINGS: NetworkLinkSettings = {...DEFAULT_NETWORK_LINK_SETTINGS, pingIntervalMs: PING_INTERVAL_MS};

const links = new Set<NetworkLink>();
const now = () => performance.now();

async function chosenTransport(): Promise<NetworkServerTransport> {
    const hostname = process.argv[HOSTNAME_ARGUMENT_INDEX];
    if (process.argv[TRANSPORT_ARGUMENT_INDEX] === BUN_TRANSPORT) return new BunWebSocketServerTransport({hostname});
    return await NodeWebSocketServerTransport.bind(ANY_FREE_PORT, {hostname});
}

async function listen(): Promise<void> {
    const listener = (await chosenTransport()).listen(ANY_FREE_PORT, connection => {
        const link = new NetworkLink(now, ECHO_LINK_SETTINGS);
        link.accept(connection);
        links.add(link);
        return link;
    });
    process.stdout.write(`${listener.port}\n`);
}

void listen();

setInterval(() => {
    for (const link of links) {
        link.update();
        for (let payload = link.receive(); payload !== undefined; payload = link.receive()) {
            if (link.state === NetworkLinkState.Open) link.send(payload);
        }
        if (link.state === NetworkLinkState.Closed) links.delete(link);
    }
}, UPDATE_INTERVAL_MS);
