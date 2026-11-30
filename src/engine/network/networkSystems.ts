import {EntityCommandBufferSystem} from "../core/entityCommandBufferSystem";
import {NetworkRoles} from "../core/networkRoles";
import {System} from "../core/system";
import type {SystemCtor} from "../core/system";
import type {World} from "../core/world";
import type {ComponentSchemaRegistry} from "../scene/componentSchemaRegistry";
import {PrefabSpawner} from "../scene/prefabSpawner";
import {SceneLoader} from "../scene/sceneLoader";
import {GhostInterpolationSystem} from "./ghostInterpolationSystem";
import {GhostReceiveSystem} from "./ghostReceiveSystem";
import {GhostSendSystem} from "./ghostSendSystem";
import {NetworkClient} from "./networkClient";
import {NETWORK_RECEIVE_PRIORITY} from "./networkPriorities";
import {NetworkServer} from "./networkServer";
import {NetworkSettings} from "./networkSettings";
import {NetworkStats} from "./networkStats";

const NO_SCENE_PATH = "";

function activeScenePathOf(world: World): string {
    return world.resources.tryGet(SceneLoader)?.active()?.path ?? NO_SCENE_PATH;
}

export function replicationRegistryOf(world: World): ComponentSchemaRegistry | undefined {
    return world.resources.tryGet(PrefabSpawner)?.registry;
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
        const resources = this.world.resources;
        const commands = this.world.getOrCreateSystem(EntityCommandBufferSystem).getEntityCommandBuffer();
        const server = resources.get(NetworkServer);
        server.update(commands, activeScenePathOf(this.world), replicationRegistryOf(this.world), resources.tryGet(NetworkSettings));
        server.updateStats(resources.getOrCreate(NetworkStats));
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
        const client = resources.get(NetworkClient);
        client.update(commands, resources.tryGet(NetworkSettings), resources.tryGet(SceneLoader), replicationRegistryOf(this.world));
        client.updateStats(resources.getOrCreate(NetworkStats));
    }
}

export const NETWORK_SYSTEMS: readonly SystemCtor<System>[] = [
    NetworkServerSystem,
    NetworkClientSystem,
    GhostSendSystem,
    GhostReceiveSystem,
    GhostInterpolationSystem,
];
