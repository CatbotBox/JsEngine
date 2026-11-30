import type {World} from "../../engine/core/world";
import {NetworkClient} from "../../engine/network/networkClient";
import {WebSocketClientTransport} from "../../engine/network/webSocketClientTransport";

export function installNetworkClient(world: World): void {
    world.resources.insert(new NetworkClient(new WebSocketClientTransport(WebSocket), world.platform.now));
}
