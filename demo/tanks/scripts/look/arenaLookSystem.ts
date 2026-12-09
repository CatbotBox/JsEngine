import {BeforeTranslationSystemGroup, NetworkRoles, System, Unchanged} from "@jsengine/engine/core";
import type {SystemCtor} from "@jsengine/engine/core";
import {PredictedSimulationGroup} from "@jsengine/engine/network";
import {AABBCollider} from "@jsengine/engine/physics";
import {Sprite} from "@jsengine/engine/rendering/2d";
import {LocalPosition} from "@jsengine/engine/translation";
import {TanksConfig} from "../../generated/config";
import type {LookConfig} from "../../generated/config";
import {ArenaBlocks, ArenaBlocksSystem} from "../arenaBlocks";
import {StaticBlock} from "../components";
import {floorImage, wallImage} from "./arenaImages";
import {ArenaFloor} from "./lookComponents";

const EXTENTS_PER_HALF_EXTENT = 2;
const HALF = 0.5;
const NO_BLOCKS = 0;
const BLOCK_ROWS = {read: {block: StaticBlock, collider: AABBCollider}, write: {sprite: Sprite}};
const FLOOR_ROWS = {read: {floor: ArenaFloor, position: LocalPosition}, write: {sprite: Sprite}};

export class ArenaLookSystem extends System {
    private _blocks = this.createEntityQuery([StaticBlock, AABBCollider, Sprite]);
    private _floors = this.createEntityQuery([ArenaFloor, LocalPosition, Sprite]);
    private _drawnLook: LookConfig | undefined;
    private _arena!: ArenaBlocks;

    override networkRoles(): NetworkRoles {
        return NetworkRoles.Client;
    }

    protected override systemGroup() {
        return BeforeTranslationSystemGroup;
    }

    override updateAfter(): readonly SystemCtor<System>[] {
        return [ArenaBlocksSystem, PredictedSimulationGroup];
    }

    protected onCreate(): void {
        this.requireResourceForUpdate(TanksConfig);
        this._arena = this.world.resources.getOrCreate(ArenaBlocks);
    }

    onUpdate(): void {
        const look = this.world.resources.get(TanksConfig).look;
        if (this._arena.count === NO_BLOCKS) return;
        this._blocks.stream(BLOCK_ROWS).consume(({block, collider, sprite}) => {
            if (sprite.image !== undefined && look === this._drawnLook) return Unchanged;
            sprite.image = wallImage(collider.halfExtentX * EXTENTS_PER_HALF_EXTENT, collider.halfExtentY * EXTENTS_PER_HALF_EXTENT, block.rgb, look);
            return undefined;
        });
        this._floors.stream(FLOOR_ROWS).consume(({floor, position, sprite}) => {
            if (sprite.image !== undefined && look === this._drawnLook) return Unchanged;
            sprite.image = floorImage(floor.widthUnits, floor.heightUnits, position.x - floor.widthUnits * HALF, position.y - floor.heightUnits * HALF, this._arena, look);
            return undefined;
        });
        this._drawnLook = look;
    }
}
