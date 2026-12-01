import type {World} from "../../engine/core/world";
import {JOIN_QUERY_PARAMETER, joinServer} from "../../engine/network/joinServer";
import {NetworkClient} from "../../engine/network/networkClient";
import {WebSocketClientTransport} from "../../engine/network/webSocketClientTransport";
import type {NetworkClientTransport} from "../../engine/network/networkTransport";
import type {PageConnection} from "./worldWorkerPlatform";

export type NetworkClientPage = Pick<PageConnection, "platform" | "query">;

export function installNetworkClient(world: World, page: NetworkClientPage, transport: NetworkClientTransport = new WebSocketClientTransport(WebSocket)): NetworkClient {
    const client = world.resources.insert(new NetworkClient(transport, page.platform.now));
    const url = new URLSearchParams(page.query).get(JOIN_QUERY_PARAMETER);
    if (url !== null) joinServer(client, url, problem => console.error(problem));
    return client;
}
