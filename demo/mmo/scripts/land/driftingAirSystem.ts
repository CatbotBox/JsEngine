import {BeforeTranslationSystemGroup, NetworkRoles, System, Unchanged} from "@jsengine/engine/core";
import type {SystemCtor} from "@jsengine/engine/core";
import {ParticleEmitter} from "@jsengine/engine/particles";
import {Camera} from "@jsengine/engine/rendering";
import {Sprite} from "@jsengine/engine/rendering/2d";
import {NO_CELL, TileMap} from "@jsengine/engine/tileMaps";
import {LocalPosition} from "@jsengine/engine/translation";
import {LandLook} from "../../generated/resources";
import type {AirLook} from "../../generated/resources";
import {LandGround} from "../land/groundComponents";
import {FollowCameraSystem} from "../diggers/followCameraSystem";
import {DriftingAir} from "./landComponents";

const AIR_ROWS = {write: {position: LocalPosition, emitter: ParticleEmitter, light: Sprite}};
const DARK = 0;
const FELT_STEPS = 2;
const NO_AIR = -1;

export class DriftingAirSystem extends System {
    private readonly _airs = this.createEntityQuery([DriftingAir, ParticleEmitter, Sprite, LocalPosition]);
    private readonly _cameras = this.createEntityQuery([Camera, LocalPosition]);
    private _air: AirLook | undefined;
    private _felt = NO_CELL;
    private readonly _lands = this.createEntityQuery([LandGround, TileMap]);

    public override networkRoles(): NetworkRoles {
        return NetworkRoles.Client;
    }

    protected override systemGroup() {
        return BeforeTranslationSystemGroup;
    }

    public override updateAfter(): readonly SystemCtor<System>[] {
        return [FollowCameraSystem];
    }

    protected override onCreate(): void {
        this.requireResourceForUpdate(LandLook);
        this.requireAnyForUpdate(this._airs);
    }

    public onUpdate(): void {
        const camera = this._cameras.tryGetSingleton({position: LocalPosition})?.position, map = this._lands.tryGetSingleton({map: TileMap})?.map as TileMap | undefined;
        if (camera === undefined || map === undefined) return;
        const {lightFadeMs} = this.world.resources.get(LandLook), {x, y} = camera, cell = map.cellAt(x, y);
        if (cell !== this._felt) {
            this._felt = cell;
            this._air = this.airAround(map, x, y) ?? this._air;
        }
        const air = this._air, step = this.world.loopTiming.tickDeltaMs / lightFadeMs;
        if (air === undefined) return;
        this._airs.stream(AIR_ROWS).consume(({position, emitter, light}) => {
            const isNew = emitter.effect !== air.effect, isOtherLight = light.tint !== air.light, wanted = isOtherLight ? DARK : air.lightShare;
            if (!isNew && !isOtherLight && light.opacity === wanted && position.x === x && position.y === y) return Unchanged;
            position.x = x;
            position.y = y;
            light.opacity = light.opacity < wanted ? Math.min(wanted, light.opacity + step) : Math.max(wanted, light.opacity - step);
            if (isOtherLight && light.opacity === DARK) light.tint = air.light;
            if (isNew) {
                emitter.effect = air.effect;
                emitter.restart();
            }
            return undefined;
        });
    }

    private airAround(map: TileMap, x: number, y: number): AirLook | undefined {
        const {airs, tiles, airReachUnits} = this.world.resources.get(LandLook), votes = airs.map(() => 0);
        for (let down = -FELT_STEPS; down <= FELT_STEPS; down++) for (let right = -FELT_STEPS; right <= FELT_STEPS; right++) {
            const tile = map.tileAt(map.cellAt(x + right * airReachUnits / FELT_STEPS, y + down * airReachUnits / FELT_STEPS))?.name, ground = tiles.find(look => look.tile === tile)?.ground;
            const air = ground === undefined ? NO_AIR : airs.findIndex(({grounds}) => grounds.includes(ground));
            if (air !== NO_AIR) votes[air]++;
        }
        const most = Math.max(...votes);
        return most === 0 ? undefined : airs[votes.indexOf(most)];
    }
}
