import type {World} from "../../engine/core/world";
import {NetworkClient} from "../../engine/network/networkClient";
import {WebSocketClientTransport} from "../../engine/network/webSocketClientTransport";
import type {PageConnection} from "./worldWorkerPlatform";

export function installNetworkClient(world: World, page: PageConnection): void {
    world.resources.insert(new NetworkClient(new WebSocketClientTransport(WebSocket), page.platform.now));
}
