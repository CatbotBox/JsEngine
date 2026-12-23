import {BeforeTranslationSystemGroup, System, Unchanged} from "@jsengine/engine/core";
import type {SystemCtor} from "@jsengine/engine/core";
import {MS_PER_SECOND} from "@jsengine/engine/math";
import {Velocity} from "@jsengine/engine/motion";
import {activeRenderBackend} from "@jsengine/engine/rendering";
import {Sprite} from "@jsengine/engine/rendering/2d";
import {LocalPosition} from "@jsengine/engine/translation";
import {BossLookSystem} from "../bosses/bossLookSystem";
import {DasherLookSystem} from "../enemies/dasherLookSystem";
import {SwarmMotionSystem} from "../flow/motionSystem";
import {HitFlashes} from "../fx/hitFlashes";
import {HitFlashSystem} from "../fx/hitFlashSystem";
import {AimMarkerSystem} from "../player/aimMarkerSystem";
import {Ship} from "../player/shipComponents";
import {simulationStepMs} from "../session";
import {TitleAttractSystem} from "../ui/title/attract";
import {ShipArtSystem} from "./shipArtSystem";
import {ANIMATED_POSE, Facing, TurningArt} from "./turningArt";
import {headingFrameOf, turnedToward} from "./turning";

const MIN_TRAVEL_UNITS_SQUARED = 1e-6;
const SHIP_ROWS = {read: {position: LocalPosition}};
const ART_ROWS = {read: {position: LocalPosition}, write: {art: TurningArt, sprite: Sprite}, optional: {velocity: Velocity}};

type Position = Readonly<Pick<LocalPosition, "x" | "y">>;

export class TurningArtSystem extends System {
    private _ships = this.createEntityQuery([Ship, LocalPosition]);
    private _art = this.createEntityQuery([TurningArt, Sprite, LocalPosition]);
    private readonly _shipPositions: number[] = [];
    private _stepMs = 0;
    private _flashes: HitFlashes | undefined;

    protected override systemGroup() {
        return BeforeTranslationSystemGroup;
    }

    override updateAfter(): readonly SystemCtor<System>[] {
        return [HitFlashSystem, BossLookSystem, ShipArtSystem, TitleAttractSystem, AimMarkerSystem, SwarmMotionSystem, DasherLookSystem];
    }

    protected onCreate(): void {
        this.requireAnyForUpdate(this._art);
    }

    onUpdate(): void {
        const backend = activeRenderBackend(this.world);
        if (backend === undefined || backend === "cells") return;
        this._stepMs = simulationStepMs(this.world);
        this._flashes = this.world.resources.tryGet(HitFlashes);
        this._shipPositions.length = 0;
        this._ships.stream(SHIP_ROWS).consume(({position}) => {
            this._shipPositions.push(position.x, position.y);
        });
        this._art.stream(ART_ROWS).consume(({position, art, sprite, velocity}) => {
            const clips = art.animation?.clips;
            if (clips === undefined) return Unchanged;
            this.aim(art, position, velocity);
            art.elapsedMs += this._stepMs;
            if (this._flashes?.isFlashImage(sprite.image) === true) return Unchanged;
            const clip = clips[headingFrameOf(art.headingRad, clips.length)];
            const image = clip.frames[art.pose === ANIMATED_POSE ? Math.floor(art.elapsedMs / clip.frameDurationsMs[0]) % clip.frames.length : art.pose];
            if (sprite.image === image) return Unchanged;
            sprite.image = image;
            return undefined;
        });
    }

    private aim(art: TurningArt, position: Position, velocity: Readonly<Pick<Velocity, "xUnitsPerSecond" | "yUnitsPerSecond">> | undefined): void {
        const firstLook = !art.placed;
        if (art.facing === Facing.Ship) this.aimAtNearestShip(art, position);
        else if (art.facing === Facing.Travel) {
            const right = velocity?.xUnitsPerSecond || (firstLook ? 0 : position.x - art.lastX);
            const down = velocity?.yUnitsPerSecond || (firstLook ? 0 : position.y - art.lastY);
            if (right * right + down * down > MIN_TRAVEL_UNITS_SQUARED) art.targetRad = Math.atan2(down, right);
            else if (firstLook) this.aimAtNearestShip(art, position);
        }
        art.headingRad = firstLook || art.turnRadPerSecond <= 0 ? art.targetRad : turnedToward(art.headingRad, art.targetRad, art.turnRadPerSecond * this._stepMs / MS_PER_SECOND);
        art.placed = true;
        art.lastX = position.x;
        art.lastY = position.y;
    }

    private aimAtNearestShip(art: TurningArt, position: Position): void {
        let nearestSquared = Number.POSITIVE_INFINITY;
        for (let i = 0; i < this._shipPositions.length; i += 2) {
            const right = this._shipPositions[i] - position.x, down = this._shipPositions[i + 1] - position.y, squared = right * right + down * down;
            if (squared >= nearestSquared) continue;
            nearestSquared = squared;
            art.targetRad = Math.atan2(down, right);
        }
    }
}
