import {commandBufferOf, createSystems, FrameLoopSettings, NetworkRoles, System, Unchanged} from "../../src/engine/core";
import type {SystemCtor, World} from "../../src/engine/core";
import {inputMapOf, Key, resolveInputActions} from "../../src/engine/input";
import type {InputMap, ResolvedInputActions} from "../../src/engine/input";
import {MS_PER_SECOND} from "../../src/engine/math";
import {ITEM_SYSTEMS} from "../../src/engine/items";
import {ActionInput, actionInputAxis, GhostOwner, NetworkServer, NetworkSettings, NetworkViewpoint, PredictedSimulationGroup} from "../../src/engine/network";
import type {ReadonlyActionInput} from "../../src/engine/network";
import {ComponentSchemaRegistry, DataAssets, FIRST_SCENE_ENTITY_ID, PrefabSpawner, registerEngineComponentSchemas, SCENE_DOCUMENT_FORMAT, SCENE_DOCUMENT_VERSION, SceneManager} from "../../src/engine/scene";
import type {SpawnedPrefab} from "../../src/engine/scene";
import {LocalPosition, LocalToWorldSystem} from "../../src/engine/translation";
import {itemStepSystem, loadBag, loadItemKinds, sharedChestSystem} from "./loadItems";
import {halfSizeUnitsOf, LoadPlace, playerSpotSeed, POSITION_STEP_UNITS, thingSpotSeed, WALK_UNITS_PER_SECOND, within} from "./loadScenario";
import type {LoadScenario, Spot} from "./loadScenario";
import {spotIn} from "./spots";
import {TickEndSystem, TickStartSystem} from "./tickTimes";

const PLAYER_PREFAB_PATH = "prefabs/player.prefab.json";
const THING_PREFAB_PATH = "prefabs/thing.prefab.json";
const ORIGIN = [0, 0, 0];
const STILL = 0;

export const WALK_ACTIONS = {left: "left", right: "right", up: "up", down: "down"} as const;

export function walkInputMap(): InputMap {
    return inputMapOf({left: {keys: [Key.A]}, right: {keys: [Key.D]}, up: {keys: [Key.W]}, down: {keys: [Key.S]}});
}

export function loadRegistry(): ComponentSchemaRegistry {
    const registry = new ComponentSchemaRegistry();
    registerEngineComponentSchemas(registry);
    return registry;
}

function prefabText(name: string, components: Readonly<Record<string, object>>): string {
    return JSON.stringify({
        format: SCENE_DOCUMENT_FORMAT,
        version: SCENE_DOCUMENT_VERSION,
        entities: [{id: FIRST_SCENE_ENTITY_ID, name, enabled: true, components: {...components, LocalPosition: {xyz: ORIGIN}, LocalToWorld: {}}}],
    });
}

export function loadWorldFiles(): Record<string, string> {
    return {
        [PLAYER_PREFAB_PATH]: prefabText("Player", {Ghost: {mode: "OwnerPredicted"}, GhostOwner: {}, ActionInput: {}}),
        [THING_PREFAB_PATH]: prefabText("Thing", {Ghost: {mode: "Interpolated"}}),
    };
}

function spawnAt(world: World, prefabPath: string, {x, y}: Spot): SpawnedPrefab {
    const {resources} = world, spawned = resources.get(PrefabSpawner).spawn(commandBufferOf(world), resources.get(DataAssets).assets.loadPrefab(prefabPath));
    const position = spawned.rootComponent(LocalPosition);
    position.x = x;
    position.y = y;
    return spawned;
}

interface WalkRow {
    readonly input: ReadonlyActionInput;
    readonly position: LocalPosition;
}

const WALK_ROWS = {read: {input: ActionInput}, write: {position: LocalPosition}};

function walkSystemWithin(halfSizeUnits: number): SystemCtor<System> {
    return class WalkSystem extends System {
        private readonly walkers = this.createEntityQuery([ActionInput, LocalPosition]);
        private actions: ResolvedInputActions<typeof WALK_ACTIONS> | undefined;

        protected override systemGroup() {
            return PredictedSimulationGroup;
        }

        protected override onCreate(): void {
            this.actions = resolveInputActions(this.world, WALK_ACTIONS);
        }

        public onUpdate(): void {
            const actions = this.actions!, unitsPerTick = WALK_UNITS_PER_SECOND * this.world.time.deltaTimeMs / MS_PER_SECOND;
            this.walkers.stream(WALK_ROWS).consume(({input, position}: WalkRow) => {
                const x = actionInputAxis(input, actions.right, actions.left), y = actionInputAxis(input, actions.down, actions.up);
                if (x === STILL && y === STILL) return Unchanged;
                position.x = within(position.x + x * unitsPerTick, halfSizeUnits);
                position.y = within(position.y + y * unitsPerTick, halfSizeUnits);
                return undefined;
            });
        }
    };
}

function playerSystemWithin(halfSizeUnits: number, hasBags: boolean): SystemCtor<System> {
    return class PlayerSystem extends System {
        private readonly playersByConnection = new Map<number, SpawnedPrefab>();

        public override networkRoles(): NetworkRoles {
            return NetworkRoles.Server;
        }

        public onUpdate(): void {
            const server = this.world.resources.tryGet(NetworkServer);
            if (server === undefined) return;
            const commands = commandBufferOf(this.world), players = this.playersByConnection;
            for (const {id, entity} of server.connections) {
                if (players.has(id)) continue;
                const player = spawnAt(this.world, PLAYER_PREFAB_PATH, spotIn(halfSizeUnits, playerSpotSeed(id)));
                player.rootComponent(GhostOwner).connectionId = id;
                commands.addComponent(entity, new NetworkViewpoint(player.root));
                if (hasBags) commands.addComponent(player.root, loadBag());
                players.set(id, player);
            }
            if (players.size === server.connectionCount) return;
            for (const [id, player] of players) {
                if (server.connectionWithId(id) !== undefined) continue;
                commands.destroyEntity(player.root);
                players.delete(id);
            }
        }
    };
}

export function startLoadWorld(world: World, {place, things, relevancyRadiusUnits, snapshotBudgetBytes, snapshotsPerSecond, ticksPerSecond, itemStepsPerPlayerPerSecond: itemSteps = 0, sharedPlaces = 0}: LoadScenario): void {
    const {resources} = world, settings = resources.getOrCreate(NetworkSettings), halfSizeUnits = halfSizeUnitsOf(place), hasBags = itemSteps > 0, hasChest = sharedPlaces > 0;
    settings.maxConnections = 0;
    settings.positionQuantizeStep = POSITION_STEP_UNITS;
    settings.relevancyRadiusUnits = relevancyRadiusUnits;
    settings.snapshotBudgetBytes = snapshotBudgetBytes;
    settings.snapshotsPerSecond = snapshotsPerSecond;
    resources.getOrCreate(FrameLoopSettings).simulationTickRate = ticksPerSecond;
    resources.insert(walkInputMap());
    if (hasBags || hasChest) resources.insert(loadItemKinds());
    new SceneManager(world, loadRegistry());
    createSystems(world, [TickStartSystem, playerSystemWithin(halfSizeUnits, hasBags), walkSystemWithin(halfSizeUnits), ...hasBags ? [itemStepSystem(itemSteps)] : [], ...hasChest ? [sharedChestSystem(spawnAt(world, THING_PREFAB_PATH, {x: 0, y: 0}).root, sharedPlaces)] : [], ...hasBags || hasChest ? ITEM_SYSTEMS : [], LocalToWorldSystem, TickEndSystem], NetworkRoles.Server);
    for (let index = 0; index < things; index++) spawnAt(world, THING_PREFAB_PATH, spotIn(halfSizeUnitsOf(LoadPlace.Spread), thingSpotSeed(index)));
}
