import {createSystems} from "../core/createSystems";
import {commandBufferOf} from "../core/entityCommandBufferSystem";
import {NetworkRoles} from "../core/networkRoles";
import {System} from "../core/system";
import type {SystemCtor} from "../core/system";
import type {World} from "../core/world";
import {InputMap} from "../input/inputMap";
import type {ComponentSchemaRegistry} from "../scene/componentSchemaRegistry";
import {PrefabSpawner} from "../scene/prefabSpawner";
import {SceneLoader} from "../scene/sceneLoader";
import {ActionInputSystem} from "./actionInputSystem";
import {GhostInterpolationSystem} from "./ghostInterpolationSystem";
import {GhostReceiveSystem} from "./ghostReceiveSystem";
import {GhostSendSystem} from "./ghostSendSystem";
import {InputCommandApplySystem} from "./inputCommandApplySystem";
import {InputCommandSendSystem} from "./inputCommandSendSystem";
import {NetworkClient, NetworkClientState} from "./networkClient";
import {restrictToNetworkRoles, systemClassesOutsideNetworkRoles} from "./networkRoleRestriction";
import {NetworkSchemas} from "./networkSchemas";
import {NetworkServer} from "./networkServer";
import {NetworkSettings} from "./networkSettings";
import {NetworkStats} from "./networkStats";
import {PrivateReceiveSystem, PrivateSendSystem} from "./privateSystems";
import {PredictedMotionSystem} from "./predictedMotionSystem";
import {PredictedSimulationGroup} from "./predictedSimulationGroup";
import {PredictionCorrectionDrawSystem, PredictionCorrectionRestoreSystem} from "./predictionCorrectionSystems";
import {BeforeTranslationSystemGroup} from "../core/beforeTranslationSystemGroup";
import {InputSystem} from "../input/inputSystem";

const NO_SCENE_PATH = "";
const NOT_RESTRICTED = -1;

function activeScenePathOf(world: World): string {
    return world.resources.tryGet(SceneLoader)?.active()?.path ?? NO_SCENE_PATH;
}

export function replicationRegistryOf(world: World): ComponentSchemaRegistry | undefined {
    return world.resources.tryGet(NetworkSchemas)?.registry ?? world.resources.tryGet(PrefabSpawner)?.registry;
}

export class NetworkServerSystem extends System {
    public override networkRoles(): NetworkRoles {
        return NetworkRoles.Server;
    }

    override updateAfter(): readonly SystemCtor<System>[] {
        return [InputSystem];
    }

    override updateBefore(): readonly SystemCtor<System>[] {
        return [GhostReceiveSystem, GhostInterpolationSystem, InputCommandApplySystem, ActionInputSystem, BeforeTranslationSystemGroup];
    }

    protected override onCreate(): void {
        this.requireResourceForUpdate(NetworkServer);
    }

    public onUpdate(): void {
        const resources = this.world.resources;
        const commands = commandBufferOf(this.world);
        const server = resources.get(NetworkServer);
        server.update(commands, activeScenePathOf(this.world), replicationRegistryOf(this.world), resources.tryGet(NetworkSettings), resources.tryGet(InputMap), this.world.time.tickCount);
        server.updateStats(resources.getOrCreate(NetworkStats));
    }
}

export class NetworkClientSystem extends System {
    private systemCountWhenRestricted = NOT_RESTRICTED;
    private readonly removedSystems: SystemCtor<System>[] = [];

    public override networkRoles(): NetworkRoles {
        return NetworkRoles.Client;
    }

    override updateAfter(): readonly SystemCtor<System>[] {
        return [InputSystem];
    }

    override updateBefore(): readonly SystemCtor<System>[] {
        return [GhostReceiveSystem, GhostInterpolationSystem, InputCommandApplySystem, ActionInputSystem, BeforeTranslationSystemGroup];
    }

    protected override onCreate(): void {
        this.requireResourceForUpdate(NetworkClient);
    }

    public onUpdate(): void {
        const resources = this.world.resources;
        const commands = commandBufferOf(this.world);
        const client = resources.get(NetworkClient);
        this.restoreAfterDisconnect(client);
        client.update(commands, resources.tryGet(NetworkSettings), resources.tryGet(SceneLoader), replicationRegistryOf(this.world), resources.tryGet(InputMap));
        client.updateStats(resources.getOrCreate(NetworkStats));
        this.keepClientOnly(client);
    }

    private restoreAfterDisconnect(client: NetworkClient): void {
        if (this.systemCountWhenRestricted === NOT_RESTRICTED || client.state !== NetworkClientState.Disconnected) return;
        this.systemCountWhenRestricted = NOT_RESTRICTED;
        createSystems(this.world, this.removedSystems.splice(0));
    }

    private keepClientOnly(client: NetworkClient): void {
        if (this.systemCountWhenRestricted === NOT_RESTRICTED) {
            if (client.state !== NetworkClientState.Connected) return;
            this.removeSystemsOutsideClient();
        } else if (this.world.systemCount !== this.systemCountWhenRestricted) {
            for (const system of this.removeSystemsOutsideClient()) {
                console.error(`NetworkClientSystem: removed ${system.constructor.name}, created after the client connected, because its network roles exclude the client`);
            }
        }
        this.systemCountWhenRestricted = this.world.systemCount;
    }

    private removeSystemsOutsideClient(): readonly System[] {
        this.removedSystems.push(...systemClassesOutsideNetworkRoles(this.world, NetworkRoles.Client));
        return restrictToNetworkRoles(this.world, NetworkRoles.Client);
    }
}

export const NETWORK_SYSTEMS: readonly SystemCtor<System>[] = [
    NetworkServerSystem,
    NetworkClientSystem,
    GhostSendSystem,
    PrivateSendSystem,
    GhostReceiveSystem,
    GhostInterpolationSystem,
    PrivateReceiveSystem,
    InputCommandApplySystem,
    ActionInputSystem,
    PredictedSimulationGroup,
    PredictedMotionSystem,
    InputCommandSendSystem,
    PredictionCorrectionDrawSystem,
    PredictionCorrectionRestoreSystem,
];
