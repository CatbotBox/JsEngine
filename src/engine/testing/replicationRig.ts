import {Component, EntityCommandBufferSystem, EntityQuery} from "../core";
import type {Entity, World} from "../core";
import {consoleOverride} from "../debugging/consoleOverride";
import {originalConsole} from "../debugging/originalConsole";
import {NetworkId} from "../network/networkId";
import type {NetworkLinkSettings} from "../network/networkLink";
import {DEFAULT_POSITION_QUANTIZE_STEP, NetworkSettings} from "../network/networkSettings";
import {componentSchema} from "../scene/componentSchemaBuilder";
import {ComponentSchemaRegistry} from "../scene/componentSchemaRegistry";
import {DataAssets} from "../scene/dataAssets";
import {registerEngineComponentSchemas} from "../scene/engineComponentSchemas";
import type {Int} from "../scene/fieldTypeAliases";
import {PrefabSpawner} from "../scene/prefabSpawner";
import type {SpawnedPrefab} from "../scene/prefabTemplate";
import {FIRST_SCENE_ENTITY_ID, SCENE_DOCUMENT_FORMAT, SCENE_DOCUMENT_VERSION} from "../scene/sceneDocument";
import type {SceneFieldValues} from "../scene/sceneDocument";
import {SceneManager} from "../scene/sceneManager";
import {LocalPosition} from "../translation/localPosition";
import {LocalToWorldSystem} from "../translation/localToWorldSystem";
import type {MemoryNetworkConditions} from "./memoryNetwork";
import {NetworkSessions} from "./networkSessions";
import type {ClientSession, ServerSession} from "./networkSessions";

export const DRONE_PREFAB_PATH = "prefabs/drone.prefab.json";
export const ROCK_PREFAB_PATH = "prefabs/rock.prefab.json";
export const LANTERN_PREFAB_PATH = "prefabs/lantern.prefab.json";
export const PILOT_PREFAB_PATH = "prefabs/pilot.prefab.json";
export const SHIP_PREFAB_PATH = "prefabs/ship.prefab.json";
export const BULLET_PREFAB_PATH = "prefabs/bullet.prefab.json";
export const BULLET_UNITS_PER_SECOND = 30;
export const AIM_ANGLE_STEP = 1 / 64;
export const LANTERN_UNLIT_INDEX = 1;
export const LANTERN_FLAME_INDEX = 2;

const LANTERN_UNLIT_SCENE_ID = 2;
const LANTERN_FLAME_SCENE_ID = 3;
export const PREFAB_BEACON_LEVEL = 1;
export const PREFAB_BEACON_GLOW = 0.5;
export const RIG_TICKS_PER_SECOND = 60;

const MS_PER_SECOND = 1000;
export const RIG_TICK_MS = MS_PER_SECOND / RIG_TICKS_PER_SECOND;

const GHOST_FIELDS: SceneFieldValues = {mode: "Interpolated"};
const OWNER_PREDICTED_GHOST_FIELDS: SceneFieldValues = {mode: "OwnerPredicted"};
const ORIGIN = [0, 0, 0];

export class Beacon extends Component {
    public level: Int = PREFAB_BEACON_LEVEL;
    public glow = 0;
}

export class Aim extends Component {
    public static readonly isInputCommand = true;

    public angle = 0;
    public firing = false;
    public label = "";
}

export function replicationRegistry(): ComponentSchemaRegistry {
    const registry = new ComponentSchemaRegistry();
    registerEngineComponentSchemas(registry);
    registry.register(componentSchema(Beacon, "Beacon").integer("level").replicated().number("glow").build());
    registry.register(componentSchema(Aim, "Aim").number("angle").replicated({quantizeStep: AIM_ANGLE_STEP}).boolean("firing").replicated().string("label").build());
    return registry;
}

function prefabText(name: string, components: Record<string, SceneFieldValues>): string {
    return JSON.stringify({
        format: SCENE_DOCUMENT_FORMAT,
        version: SCENE_DOCUMENT_VERSION,
        entities: [{id: FIRST_SCENE_ENTITY_ID, name, enabled: true, components}],
    });
}

function lanternPrefabText(): string {
    const child = {LocalPosition: {xyz: ORIGIN}, LocalToWorld: {}, Parent: {entity: FIRST_SCENE_ENTITY_ID}};
    return JSON.stringify({
        format: SCENE_DOCUMENT_FORMAT,
        version: SCENE_DOCUMENT_VERSION,
        entities: [
            {id: FIRST_SCENE_ENTITY_ID, name: "Lantern", enabled: true, components: {Ghost: GHOST_FIELDS, LocalPosition: {xyz: ORIGIN}, LocalToWorld: {}}},
            {id: LANTERN_UNLIT_SCENE_ID, name: "Unlit", enabled: false, components: child},
            {id: LANTERN_FLAME_SCENE_ID, name: "Flame", enabled: true, components: child},
        ],
    });
}

export function replicationProjectFiles(): Record<string, string> {
    return {
        [DRONE_PREFAB_PATH]: prefabText("Drone", {
            Ghost: GHOST_FIELDS,
            LocalPosition: {xyz: ORIGIN},
            LocalToWorld: {},
            Beacon: {level: PREFAB_BEACON_LEVEL, glow: PREFAB_BEACON_GLOW},
        }),
        [ROCK_PREFAB_PATH]: prefabText("Rock", {Ghost: GHOST_FIELDS, LocalPosition: {xyz: ORIGIN}, LocalToWorld: {}}),
        [LANTERN_PREFAB_PATH]: lanternPrefabText(),
        [PILOT_PREFAB_PATH]: prefabText("Pilot", {
            Ghost: GHOST_FIELDS,
            GhostOwner: {},
            ActionInput: {},
            Aim: {},
            LocalPosition: {xyz: ORIGIN},
            LocalToWorld: {},
        }),
        [SHIP_PREFAB_PATH]: prefabText("Ship", {
            Ghost: OWNER_PREDICTED_GHOST_FIELDS,
            GhostOwner: {},
            ActionInput: {},
            Aim: {},
            LocalPosition: {xyz: ORIGIN},
            LocalToWorld: {},
        }),
        [BULLET_PREFAB_PATH]: prefabText("Bullet", {
            Ghost: OWNER_PREDICTED_GHOST_FIELDS,
            GhostOwner: {},
            LocalPosition: {xyz: ORIGIN},
            LocalToWorld: {},
            Velocity: {xUnitsPerSecond: BULLET_UNITS_PER_SECOND, yUnitsPerSecond: 0, zUnitsPerSecond: 0},
        }),
    };
}

export function spawnPrefab(world: World, path: string): SpawnedPrefab {
    const resources = world.resources;
    const commands = world.getOrCreateSystem(EntityCommandBufferSystem).getEntityCommandBuffer();
    return resources.get(PrefabSpawner).spawn(commands, resources.get(DataAssets).assets.loadPrefab(path));
}

export type ConsoleMethod = "warn" | "error";

function ignore(): void {
}

export function consoleMessagesDuring(method: ConsoleMethod, action: () => void): string[] {
    const messages: string[] = [];
    const methods: Record<string, (...args: unknown[]) => void> = {};
    for (const key in originalConsole) methods[key] = ignore;
    methods[method] = (...args: unknown[]) => messages.push(args.map(String).join(" "));
    const recorder = methods as unknown as Console;
    consoleOverride.removeConsoleEventListener(originalConsole);
    consoleOverride.addConsoleEventListener(recorder);
    try {
        action();
    } finally {
        consoleOverride.removeConsoleEventListener(recorder);
        consoleOverride.addConsoleEventListener(originalConsole);
    }
    return messages;
}

export interface GhostPosition {
    readonly id: number;
    readonly entity: Entity;
    readonly x: number;
    readonly y: number;
    readonly z: number;
}

export function ghostPositionsIn(world: World): GhostPosition[] {
    const positions: GhostPosition[] = [];
    const query = new EntityQuery(world, [NetworkId, LocalPosition]);
    query.stream({read: {id: NetworkId, position: LocalPosition}}, {includeEntity: true, includeDisabled: true}).consume(({entity, id, position}) => {
        positions.push({id: id.id, entity, x: position.x, y: position.y, z: position.z});
    });
    query.dispose();
    return positions.sort((a, b) => a.id - b.id);
}

export function networkIdsIn(world: World): number[] {
    const ids: number[] = [];
    const query = new EntityQuery(world, [NetworkId]);
    query.stream({read: {id: NetworkId}}, {includeDisabled: true}).consume(({id}) => {
        ids.push(id.id);
    });
    query.dispose();
    return ids.sort((a, b) => a - b);
}

export class ReplicationRig {
    public readonly sessions: NetworkSessions;
    public readonly server: ServerSession;
    public readonly clients: ClientSession[] = [];
    private readonly worlds: World[] = [];

    public constructor(
        conditions?: MemoryNetworkConditions,
        serverSettings?: NetworkLinkSettings,
        private readonly positionQuantizeStep: number = DEFAULT_POSITION_QUANTIZE_STEP,
    ) {
        this.sessions = new NetworkSessions(replicationProjectFiles());
        if (conditions !== undefined) this.sessions.network.conditions = conditions;
        this.server = this.sessions.serverWorld(serverSettings);
        this.server.world.resources.getOrCreate(NetworkSettings).positionQuantizeStep = positionQuantizeStep;
        new SceneManager(this.server.world, replicationRegistry());
        this.worlds.push(this.server.world);
    }

    public addClient(): ClientSession {
        const session = this.sessions.clientWorld();
        session.world.resources.getOrCreate(NetworkSettings).positionQuantizeStep = this.positionQuantizeStep;
        new SceneManager(session.world, replicationRegistry());
        session.world.getOrCreateSystem(LocalToWorldSystem);
        session.client.connect(this.server.url);
        this.clients.push(session);
        this.worlds.push(session.world);
        return session;
    }

    public tick(): void {
        this.sessions.network.advance(RIG_TICK_MS);
        for (const world of this.worlds) world.step();
    }

    public run(ticks: number): void {
        for (let i = 0; i < ticks; i++) this.tick();
    }
}
