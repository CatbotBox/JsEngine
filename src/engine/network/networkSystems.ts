import {EntityCommandBufferSystem} from "../core/entityCommandBufferSystem";
import {NetworkRoles} from "../core/networkRoles";
import {System} from "../core/system";
import type {SystemCtor} from "../core/system";
import type {World} from "../core/world";
import {SceneLoader} from "../scene/sceneLoader";
import {NetworkClient} from "./networkClient";
import {NetworkServer} from "./networkServer";
import {NetworkSettings} from "./networkSettings";

export const NETWORK_RECEIVE_PRIORITY = -1000;

const NO_SCENE_PATH = "";

function activeScenePathOf(world: World): string {
    return world.resources.tryGet(SceneLoader)?.active()?.path ?? NO_SCENE_PATH;
}

export class NetworkServerSystem extends System {
    public override networkRoles(): NetworkRoles {
        return NetworkRoles.Server;
    }

    public override priority(): number {
        return NETWORK_RECEIVE_PRIORITY;
    }

    protected override onCreate(): void {
        this.requireResourceForUpdate(NetworkServer);
    }

    public onUpdate(): void {
        const commands = this.world.getOrCreateSystem(EntityCommandBufferSystem).getEntityCommandBuffer();
        this.world.resources.get(NetworkServer).update(commands, activeScenePathOf(this.world));
    }
}

export class NetworkClientSystem extends System {
    public override networkRoles(): NetworkRoles {
        return NetworkRoles.Client;
    }

    public override priority(): number {
        return NETWORK_RECEIVE_PRIORITY;
    }

    protected override onCreate(): void {
        this.requireResourceForUpdate(NetworkClient);
    }

    public onUpdate(): void {
        const resources = this.world.resources;
        const commands = this.world.getOrCreateSystem(EntityCommandBufferSystem).getEntityCommandBuffer();
        resources.get(NetworkClient).update(commands, resources.tryGet(NetworkSettings), resources.tryGet(SceneLoader));
    }
}

export const NETWORK_SYSTEMS: readonly SystemCtor<System>[] = [NetworkServerSystem, NetworkClientSystem];
