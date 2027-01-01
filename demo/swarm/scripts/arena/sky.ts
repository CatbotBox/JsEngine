import {BeforeTranslationSystemGroup, commandBufferOf, System} from "@jsengine/engine/core";
import type {SystemCtor} from "@jsengine/engine/core";
import {MS_PER_SECOND} from "@jsengine/engine/math";
import {InterpolatedGhost, PredictedSimulationGroup} from "@jsengine/engine/network";
import {activeRenderBackend, RenderBounds} from "@jsengine/engine/rendering";
import {Sprite} from "@jsengine/engine/rendering/2d";
import {LocalPosition, LocalToWorld} from "@jsengine/engine/translation";
import {SwarmConfig, SwarmState} from "../../generated/resources";
import type {SkyConfig} from "../../generated/resources";
import {Ship} from "../player/shipComponents";
import {SwarmArena, SwarmArenaSystem} from "./arena";
import {SkyPiece} from "./skyPiece";
import {placePlanet, placeTile, PLANET_TILE, sectorOfWave} from "./skyPlacement";

const SKY_ENTITY_NAME = "sky";
const SHOWN_LAYER = 0;
const SKY_LAYERS = 2;
const LAYER_DEPTH_UNITS = 0.5;
const FULL_OPACITY = 1;
const INVISIBLE = 0;
const PIECE_ROWS = {read: {piece: SkyPiece}, write: {sprite: Sprite, position: LocalPosition}};

export class SkySystem extends System {
    private _pieces = this.createEntityQuery([SkyPiece, Sprite, LocalPosition]);
    private _ships = this.createEntityQuery([Ship, LocalPosition], [InterpolatedGhost]);
    private _spawnQueued = false;
    private _elapsedSeconds = 0;

    protected override systemGroup() {
        return BeforeTranslationSystemGroup;
    }

    override updateAfter(): readonly SystemCtor<System>[] {
        return [SwarmArenaSystem];
    }

    override updateBefore(): readonly SystemCtor<System>[] {
        return [PredictedSimulationGroup];
    }

    protected onCreate(): void {
        this.requireResourceForUpdate(SwarmConfig);
        this.requireResourceForUpdate(SwarmState);
        this.requireResourceForUpdate(SwarmArena);
    }

    onUpdate(): void {
        const backend = activeRenderBackend(this.world), sky = this.world.resources.get(SwarmConfig).backdrop.sky;
        if (backend === undefined || backend === "cells" || sky.sectors.length === 0) return;
        const arena = this.world.resources.get(SwarmArena);
        const elapsedMs = this.world.time.deltaTimeMs, wanted = sectorOfWave(this.world.resources.get(SwarmState).wave, sky.wavesPerSector, sky.sectors.length);
        if (this._pieces.entityCountIncludingDisabled() === 0) {
            if (!this._spawnQueued) this.spawn(sky);
            this._spawnQueued = true;
            arena.shownSector = arena.incomingSector = wanted;
            return;
        }
        this._spawnQueued = false;
        this._elapsedSeconds += elapsedMs / MS_PER_SECOND;
        this.fadeToward(arena, wanted, elapsedMs / sky.fadeMs);
        this.sway(arena, 1 - Math.exp(-elapsedMs / sky.swayMs));
        this._pieces.stream(PIECE_ROWS).consume(({piece, sprite, position}) => {
            const shown = piece.layer === SHOWN_LAYER, sector = sky.sectors[shown ? arena.shownSector : arena.incomingSector];
            sprite.opacity = shown ? FULL_OPACITY : arena.incomingSectorOpacity;
            if (sprite.opacity === INVISIBLE) {
                sprite.image = undefined;
                return;
            }
            if (piece.tile === PLANET_TILE) placePlanet(sector, arena, sprite, position);
            else if (backend === "gpu") placeTile(sector, sky, piece.tile, this._elapsedSeconds, arena, sprite, position);
        });
    }

    private sway(arena: SwarmArena, share: number): void {
        const ship = this._ships.tryGetSingleton({position: LocalPosition})?.position;
        if (ship === undefined) return;
        arena.swayXUnits += (ship.x - arena.swayXUnits) * share;
        arena.swayYUnits += (ship.y - arena.swayYUnits) * share;
    }

    private fadeToward(arena: SwarmArena, wanted: number, step: number): void {
        if (arena.incomingSector === arena.shownSector) {
            arena.incomingSector = wanted;
            arena.incomingSectorOpacity = 0;
            return;
        }
        arena.incomingSectorOpacity = Math.min(FULL_OPACITY, arena.incomingSectorOpacity + step);
        if (arena.incomingSectorOpacity < FULL_OPACITY) return;
        arena.shownSector = arena.incomingSector;
        arena.incomingSectorOpacity = 0;
    }

    private spawn(sky: SkyConfig): void {
        const buffer = commandBufferOf(this.world);
        for (let layer = 0; layer < SKY_LAYERS; layer++) for (let tile = 0; tile <= PLANET_TILE; tile++) {
            const piece = new SkyPiece(), depth = (tile === PLANET_TILE ? sky.planetDepthUnits : sky.depthUnits) - layer * LAYER_DEPTH_UNITS;
            piece.layer = layer;
            piece.tile = tile;
            buffer.createEntity(SKY_ENTITY_NAME, [new LocalPosition(0, 0, depth), new Sprite(), new LocalToWorld(), new RenderBounds(), piece]);
        }
    }
}
