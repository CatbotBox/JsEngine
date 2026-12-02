import {DEFAULT_NETWORK_LINK_SETTINGS, NetworkLink, NetworkLinkState} from "../../src/engine/network";
import type {NetworkLinkSettings} from "../../src/engine/network";
import {BunWebSocketServerTransport} from "../../src/hosts/server";

const ANY_FREE_PORT = 0;
const HOSTNAME_ARGUMENT_INDEX = 2;
const PING_INTERVAL_MS = 50;
const UPDATE_INTERVAL_MS = 5;
const ECHO_LINK_SETTINGS: NetworkLinkSettings = {...DEFAULT_NETWORK_LINK_SETTINGS, pingIntervalMs: PING_INTERVAL_MS};

const links = new Set<NetworkLink>();
const now = () => performance.now();
const transport = new BunWebSocketServerTransport({hostname: process.argv[HOSTNAME_ARGUMENT_INDEX]});
const listener = transport.listen(ANY_FREE_PORT, connection => {
    const link = new NetworkLink(now, ECHO_LINK_SETTINGS);
    link.accept(connection);
    links.add(link);
    return link;
});
process.stdout.write(`${listener.port}\n`);

setInterval(() => {
    for (const link of links) {
        link.update();
        for (let payload = link.receive(); payload !== undefined; payload = link.receive()) {
            if (link.state === NetworkLinkState.Open) link.send(payload);
        }
        if (link.state === NetworkLinkState.Closed) links.delete(link);
    }
}, UPDATE_INTERVAL_MS);
