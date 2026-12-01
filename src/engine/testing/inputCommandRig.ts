import {createSystems, EntityQuery, NetworkRoles, System} from "../core";
import type {Entity, World} from "../core";
import {Input} from "../input/input";
import {NO_MODIFIERS} from "../input/inputEvent";
import {inputMapOf} from "../input/inputMap";
import type {InputMap} from "../input/inputMap";
import {Key} from "../input/key";
import {GhostOwner} from "../network/ghostOwner";
import {NetworkId} from "../network/networkId";
import {NetworkServer} from "../network/networkServer";
import type {MemoryNetworkConditions} from "./memoryNetwork";
import type {ClientSession} from "./networkSessions";
import {PILOT_PREFAB_PATH, ReplicationRig, spawnPrefab} from "./replicationRig";

export const PILOT_ACTIONS = {left: "left", right: "right", fire: "fire", throttle: "throttle"} as const;

const NOT_REPEATED = false;

export function pilotInputMap(): InputMap {
    return inputMapOf({
        left: {keys: [Key.A]},
        right: {keys: [Key.D]},
        fire: {keys: [Key.Space]},
        throttle: {keys: [Key.W]},
    });
}

export function pressKey(world: World, key: Key): void {
    world.resources.getOrCreate(Input).enqueue({type: "keyDown", key, repeat: NOT_REPEATED, ...NO_MODIFIERS});
}

export function releaseKey(world: World, key: Key): void {
    world.resources.getOrCreate(Input).enqueue({type: "keyUp", key, ...NO_MODIFIERS});
}

export class PilotSpawner extends System {
    private readonly piloted = new Set<number>();

    public override networkRoles(): NetworkRoles {
        return NetworkRoles.Server;
    }

    public onUpdate(): void {
        const server = this.world.resources.tryGet(NetworkServer);
        if (server === undefined) return;
        const connections = server.connections;
        for (let i = 0; i < connections.length; i++) {
            const id = connections[i].id;
            if (this.piloted.has(id)) continue;
            this.piloted.add(id);
            spawnPrefab(this.world, PILOT_PREFAB_PATH).rootComponent(GhostOwner).connectionId = id;
        }
    }
}

export interface OwnedGhost {
    readonly entity: Entity;
    readonly ghostId: number;
    readonly ownerId: number;
}

export function ownedGhostsIn(world: World): OwnedGhost[] {
    const ghosts: OwnedGhost[] = [];
    const query = new EntityQuery(world, [GhostOwner, NetworkId]);
    query.stream({read: {owner: GhostOwner, id: NetworkId}}, {includeEntity: true, includeDisabled: true}).consume(({entity, owner, id}) => {
        ghosts.push({entity, ghostId: id.id, ownerId: owner.connectionId});
    });
    query.dispose();
    return ghosts.sort((a, b) => a.ghostId - b.ghostId);
}

export class InputCommandRig {
    public readonly rig: ReplicationRig;

    public constructor(conditions?: MemoryNetworkConditions) {
        this.rig = new ReplicationRig(conditions);
        this.rig.server.world.resources.insert(pilotInputMap());
        createSystems(this.rig.server.world, [PilotSpawner], NetworkRoles.Server);
    }

    public get serverWorld(): World {
        return this.rig.server.world;
    }

    public get serverTick(): number {
        return this.rig.server.world.time.tickCount;
    }

    public addClient(): ClientSession {
        const session = this.rig.addClient();
        session.world.resources.insert(pilotInputMap());
        return session;
    }

    public tick(): void {
        this.rig.tick();
    }

    public run(ticks: number): void {
        this.rig.run(ticks);
    }
}
