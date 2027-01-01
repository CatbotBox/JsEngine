import {BeforeTranslationSystemGroup, NetworkRoles, System, Unchanged} from "@jsengine/engine/core";
import type {SystemCtor} from "@jsengine/engine/core";
import {PredictedSimulationGroup} from "@jsengine/engine/network";
import {AABBCollider} from "@jsengine/engine/physics";
import {Sprite} from "@jsengine/engine/rendering/2d";
import {LocalPosition} from "@jsengine/engine/translation";
import {TanksConfig} from "../../generated/resources";
import type {LookConfig} from "../../generated/resources";
import {ArenaBlocks, ArenaBlocksSystem} from "../arenaBlocks";
import {StaticBlock} from "../components";
import {fineArtOf} from "../art/tanksArt";
import {themedFloorLook} from "./themedFloor";
import type {WallRect} from "../art/wallArt";
import {floorImage, layoutSeedOf, wallImage} from "./arenaImages";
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
        const isDrawn = look === this._drawnLook, art = fineArtOf(this.world);
        let hasFineFloor = false;
        this._floors.stream(FLOOR_ROWS).consume(({floor, position, sprite}) => {
            const fineImage = art?.arena({
                theme: floor.theme, widthUnits: floor.widthUnits, heightUnits: floor.heightUnits, walls: this.wallsAround(floor, position.x, position.y), seed: layoutSeedOf(this._arena),
            });
            hasFineFloor ||= fineImage !== undefined;
            if (fineImage === undefined && sprite.image !== undefined && isDrawn || fineImage !== undefined && sprite.image === fineImage) return Unchanged;
            sprite.image = fineImage ?? floorImage(floor.widthUnits, floor.heightUnits, position.x - floor.widthUnits * HALF, position.y - floor.heightUnits * HALF, this._arena, themedFloorLook(look, floor.theme));
            return undefined;
        });
        this._blocks.stream(BLOCK_ROWS).consume(({block, collider, sprite}) => {
            if (hasFineFloor) {
                if (sprite.image === undefined) return Unchanged;
                sprite.image = undefined;
                return undefined;
            }
            if (sprite.image !== undefined && isDrawn) return Unchanged;
            sprite.image = wallImage(collider.halfExtentX * EXTENTS_PER_HALF_EXTENT, collider.halfExtentY * EXTENTS_PER_HALF_EXTENT, block.rgb, look);
            return undefined;
        });
        this._drawnLook = look;
    }

    private wallsAround(floor: Readonly<ArenaFloor>, centreX: number, centreY: number): readonly WallRect[] {
        const arena = this._arena, halfWidth = floor.widthUnits * HALF, halfHeight = floor.heightUnits * HALF;
        return Array.from({length: arena.count}, (_, block): WallRect => {
            const x = (arena.minXAt(block) + arena.maxXAt(block)) * HALF - centreX, y = (arena.minYAt(block) + arena.maxYAt(block)) * HALF - centreY;
            return {x, y, halfX: (arena.maxXAt(block) - arena.minXAt(block)) * HALF, halfY: (arena.maxYAt(block) - arena.minYAt(block)) * HALF, border: Math.abs(x) > halfWidth || Math.abs(y) > halfHeight};
        });
    }
}
