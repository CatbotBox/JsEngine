import {BeforeTranslationSystemGroup, commandBufferOf, NULL_ENTITY, System} from "@jsengine/engine/core";
import type {Entity, SystemCtor} from "@jsengine/engine/core";
import {activeRenderBackend, CellsRenderBackend, Color} from "@jsengine/engine/rendering";
import {Sprite} from "@jsengine/engine/rendering/2d";
import {LocalPosition, LocalToWorld, Parent} from "@jsengine/engine/translation";
import {MS_PER_SECOND} from "@jsengine/engine/math";
import {SwarmStar, SwarmStarfield} from "./arenaComponents";
import {SwarmConfig} from "../../generated/resources";
import type {StarLayer} from "../../generated/resources";
import {SwarmArena, SwarmArenaSystem} from "./arena";
import {driftedOffset, hashedFraction} from "./starPlacement";

const STAR_ENTITY_NAME = "star";
const ACROSS_SALT = 0x2545F491;
const DOWN_SALT = 0x6A09E667;
const POSITION_STRIDE = LocalPosition.f32Width;
const POSITION_X = 0;
const POSITION_Y = 1;
const NO_EXTENT = 0;
const MIN_EXTENT_UNITS = 1;
const WITH_ENTITIES = {includeEntity: true} as const;
const ANCHOR_ROWS = {read: {starfield: SwarmStarfield}};
const STAR_ROWS = {read: {star: SwarmStar}, write: {position: LocalPosition}};

export class StarfieldSystem extends System {
    private _anchors = this.createEntityQuery([SwarmStarfield, LocalToWorld]);
    private _stars = this.createEntityQuery([SwarmStar, LocalPosition]);
    private _anchor: Entity = NULL_ENTITY;
    private _spawnQueued = false;
    private _arena!: SwarmArena;
    private _elapsedSeconds = 0;
    private _layers: readonly StarLayer[] = [];
    private _widthUnits = NO_EXTENT;
    private _heightUnits = NO_EXTENT;

    protected override systemGroup() {
        return BeforeTranslationSystemGroup;
    }

    override updateAfter(): readonly SystemCtor<System>[] {
        return [SwarmArenaSystem];
    }

    protected onCreate(): void {
        this.requireResourceForUpdate(SwarmConfig);
        this.requireResourceForUpdate(SwarmArena);
        this.requireAnyForUpdate(this._anchors);
    }

    onUpdate(): void {
        if (activeRenderBackend(this.world) === undefined) return;
        this._arena = this.world.resources.get(SwarmArena);
        const view = this._arena.view;
        this._layers = this.world.resources.get(SwarmConfig).backdrop.stars;
        this._widthUnits = view.widthUnits;
        this._heightUnits = view.heightUnits;
        this._elapsedSeconds += this.world.time.deltaTimeMs / MS_PER_SECOND;
        if (this._stars.entityCountIncludingDisabled() === 0) {
            if (!this._spawnQueued) this.spawnStars();
            this._spawnQueued = true;
            return;
        }
        this._spawnQueued = false;
        this._stars.stream(STAR_ROWS).consumeSpans(({start, end, cols, stores}) => {
            const positions = cols.position!, stars = stores.star!;
            for (let i = start; i < end; i++) {
                const star = stars.get(i) as SwarmStar, layer = this._layers[star.layer];
                if (layer === undefined) continue;
                const p = i * POSITION_STRIDE;
                positions[p + POSITION_X] = this.xOf(star, layer);
                positions[p + POSITION_Y] = this.yOf(star, layer);
            }
        });
    }

    private xOf(star: SwarmStar, layer: StarLayer): number {
        return driftedOffset(star.across - this._arena.swayXUnits * layer.parallax / Math.max(MIN_EXTENT_UNITS, this._widthUnits), layer.driftXUnitsPerSecond, this._elapsedSeconds, this._widthUnits);
    }

    private yOf(star: SwarmStar, layer: StarLayer): number {
        return driftedOffset(star.down - this._arena.swayYUnits * layer.parallax / Math.max(MIN_EXTENT_UNITS, this._heightUnits), layer.driftYUnitsPerSecond, this._elapsedSeconds, this._heightUnits);
    }

    private spawnStars(): void {
        this._anchor = NULL_ENTITY;
        this._anchors.stream(ANCHOR_ROWS, WITH_ENTITIES).consume(({entity}) => {
            if (this._anchor === NULL_ENTITY) this._anchor = entity;
        });
        const buffer = commandBufferOf(this.world), onCells = this.world.resources.tryGet(CellsRenderBackend) !== undefined;
        let index = 0;
        for (let layerIndex = 0; layerIndex < this._layers.length; layerIndex++) {
            const layer = this._layers[layerIndex], count = onCells ? layer.cellsCount : layer.count;
            for (let i = 0; i < count; i++, index++) {
                if (layer.image === undefined) continue;
                const star = new SwarmStar();
                star.layer = layerIndex;
                star.across = hashedFraction(index, ACROSS_SALT);
                star.down = hashedFraction(index, DOWN_SALT);
                const tint = layer.tints.length > 0 ? layer.tints[i % layer.tints.length] : Color.WHITE;
                const position = new LocalPosition(this.xOf(star, layer), this.yOf(star, layer), layer.depthUnits);
                buffer.createEntity(STAR_ENTITY_NAME, [new Parent(this._anchor), position, new Sprite(onCells ? layer.cellsImage : layer.image, tint), new LocalToWorld(), star]);
            }
        }
    }
}
