import {join} from "path";
import {App, BeforeTranslationSystemGroup, createSystems, EntityQuery, NetworkRoles, System} from "../../../src/engine/core";
import type {SystemCtor, World} from "../../../src/engine/core";
import {InputMap} from "../../../src/engine/input";
import {Random} from "../../../src/engine/math";
import {GhostOwner, NetworkSettings, positionQuantizeStepOf, PredictedSimulationGroup, replicationRegistryOf} from "../../../src/engine/network";
import type {SchemaEntry} from "../../../src/engine/scene";
import {TileMap} from "../../../src/engine/tileMaps";
import {LocalPosition} from "../../../src/engine/translation";
import {nodePlatform} from "../../../src/hosts/terminal";
import {backendTypeNames} from "../../../src/toolchain/generate/reachability";
import {REPO_ROOT} from "../../../src/toolchain/repoPaths";
import {startProject} from "../../../demo/underworks/generated/game";
import {Digger} from "../../../demo/underworks/scripts/diggers/diggerComponents";
import type {LoadGame} from "../../networkLoad/loadGame";
import {LoadPlace, playerSpotSeed} from "../../networkLoad/loadScenario";
import {TickEndSystem, TickStartSystem} from "../../networkLoad/tickTimes";
import {CaveMap, CaveWalker} from "./caveWalker";

const PROJECT_FOLDER = join(REPO_ROOT, "demo", "underworks");
const WALK_ACTIONS = {left: "walkLeft", right: "walkRight", up: "walkUp", down: "walkDown"} as const;
const WALKS_BY_SIGHT = true;
const HOST_SCHEMAS: readonly SchemaEntry[] = [{kind: "otherBackendTypes", names: backendTypeNames()}];
const DIGGER_ROWS = {read: {owner: GhostOwner}, write: {position: LocalPosition}};

async function startServerWorld(world: World): Promise<void> {
    await startProject(world, {directory: PROJECT_FOLDER, networkRoles: NetworkRoles.Server, hostSchemas: HOST_SCHEMAS});
}

function caveMapOf(world: World): CaveMap {
    const maps = new EntityQuery(world, [TileMap]), map = maps.tryGetSingleton({map: TileMap})?.map as TileMap | undefined;
    maps.dispose();
    if (map === undefined) throw new Error("the start scene of Underworks has no tile map for the bots to walk on");
    return new CaveMap(map);
}

class ScatterSystem extends System {
    private readonly _diggers = this.createEntityQuery([Digger, GhostOwner, LocalPosition]);
    private readonly _scattered = new Set<number>();
    private _cave: CaveMap | undefined;

    protected override systemGroup() {
        return BeforeTranslationSystemGroup;
    }

    public override updateBefore(): readonly SystemCtor<System>[] {
        return [PredictedSimulationGroup];
    }

    public onUpdate(): void {
        this._diggers.stream(DIGGER_ROWS).consume(({owner: {connectionId}, position}) => {
            if (this._scattered.has(connectionId)) return;
            this._scattered.add(connectionId);
            const cave = this._cave ??= caveMapOf(this.world), {x, y} = cave.middleOf(cave.openTiles[new Random(playerSpotSeed(connectionId)).indexBelow(cave.openTiles.length)]);
            position.x = x;
            position.y = y;
        });
    }
}

export const UNDERWORKS_GAME: LoadGame = {
    platform: nodePlatform,
    startServer: async (world, {place}) => {
        await startServerWorld(world);
        createSystems(world, [TickStartSystem, TickEndSystem, ...place === LoadPlace.Spread ? [ScatterSystem] : []], NetworkRoles.Server);
    },
    rules: async () => {
        const world = new App({platform: nodePlatform()}).createWorld();
        await startServerWorld(world);
        world.step();
        const cave = caveMapOf(world), registry = replicationRegistryOf(world);
        if (registry === undefined) throw new Error("Underworks started without its component schemas");
        return {
            registry,
            inputMap: world.resources.get(InputMap),
            walkActions: WALK_ACTIONS,
            positionStepUnits: positionQuantizeStepOf(world.resources.get(NetworkSettings)),
            walksBySight: WALKS_BY_SIGHT,
            walkerFor: (_, random) => new CaveWalker(cave, random),
        };
    },
};
