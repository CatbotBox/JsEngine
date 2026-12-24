import {NULL_ENTITY, System} from "@jsengine/engine/core";
import type {Entity} from "@jsengine/engine/core";
import {HostedProject} from "@jsengine/engine/hostedWorlds";
import {Vec3} from "@jsengine/engine/math";
import {ParticleEmitter, particleEffectShowsMeshes, particlesOf, ParticleSystem} from "@jsengine/engine/particles";
import type {ParticleEffect} from "@jsengine/engine/particles";
import {Camera, SCREEN_UNIT_HEIGHT_PER_WIDTH, ScreenSize} from "@jsengine/engine/rendering";
import {FieldOfView} from "@jsengine/engine/rendering/3d";
import {LocalPosition, LocalRotation} from "@jsengine/engine/translation";
import {boundsCenter, degreesToRadians, fitOrbitCamera, poseOfOrbitCamera} from "../../../../model/editorCameraMath";
import type {CameraPose, OrbitCamera} from "../../../../model/editorCameraMath";
import {EmitterPlayback} from "../../../../model/emitterPlayback";
import {MOST_PREVIEWED_PER_LAYER} from "../../../../model/previewLimits";
import {particleReachOf} from "./particleReach";
import type {ParticleReach} from "./particleReach";
import {PreviewedEffect} from "./previewedEffect";

const PIXEL_SETTINGS_TYPE_NAME = "PixelRenderSettings";
const EMITTER_SPOT = Vec3.alloc();
const TICKS_BEFORE_FRAMING_A_CHANGE = 20;
const MOST_REPLAYED_TICKS = 600;
const MOST_REPLAYED_PARTICLES = 500_000;
const NOTHING_SHOWN = -1;
const LEAST_WIDTH_UNITS = 12;
const LEAST_HEIGHT_UNITS = 8;
const ROOM_AROUND_REACH = 1.15;
const FIELD_OF_VIEW_DEGREES = 40;
const VIEW_FROM: OrbitCamera = {pivot: [0, 0, 0], yawDegrees: -25, pitchDegrees: 40, distance: 10};
const FLAT_ROTATION: CameraPose["rotation"] = [0, 0, 0, 1];
const SQUARE = 1;

interface FittedView {
    fitWidthUnits: number;
    fitHeightUnits: number;
}

export class ParticlePreviewSystem extends System {
    private readonly _cameras = this.createEntityQuery([Camera, LocalPosition, LocalRotation]);
    private readonly _emitter = new ParticleEmitter();
    private _playback!: EmitterPlayback;
    private _shownChanges = NOTHING_SHOWN;
    private _framedChanges = NOTHING_SHOWN;
    private _restarts = 0;
    private _steps = 0;
    private _ticksSinceChange = 0;
    private _reach: ParticleReach | undefined;
    private _widthPerHeight = SQUARE;

    protected override onCreate(): void {
        const particles = particlesOf(this.world);
        this.world.getOrCreateSystem(ParticleSystem).enabled = false;
        particles.mostPerLayer = MOST_PREVIEWED_PER_LAYER;
        this._playback = new EmitterPlayback(particles);
    }

    onUpdate(): void {
        const previewed = this.world.resources.getOrCreate(PreviewedEffect), {effect} = previewed;
        if (effect === undefined) return;
        if (this._emitter.effect !== effect) {
            this._emitter.effect = effect;
            this._reach = undefined;
            this._playback.open([{entity: NULL_ENTITY, emitter: this._emitter, position: () => EMITTER_SPOT}]);
        }
        if (previewed.changes !== this._shownChanges) this.replay(previewed.changes);
        else this._ticksSinceChange++;
        if (previewed.restarts !== this._restarts) {
            this._restarts = previewed.restarts;
            this._playback.restart();
        }
        this.play(previewed);
        previewed.aliveCount = particlesOf(this.world).aliveCount();
        previewed.holdsBack = this.holdsBack(effect);
        this.frame(effect);
    }

    private play(previewed: PreviewedEffect): void {
        const {tickDeltaMs} = this.world.loopTiming;
        if (!previewed.paused) this._playback.play(tickDeltaMs);
        for (; this._steps < previewed.steps; this._steps++) this._playback.step(tickDeltaMs);
    }

    private replay(changes: number): void {
        const ticks = Math.min(this._playback.ticks, MOST_REPLAYED_TICKS);
        this._shownChanges = changes;
        this._ticksSinceChange = 0;
        this._playback.restart();
        for (let tick = 0, replayed = 0; tick < ticks && replayed < MOST_REPLAYED_PARTICLES; tick++) {
            this._playback.advance(this.world.loopTiming.tickDeltaMs);
            replayed += particlesOf(this.world).aliveCount();
        }
    }

    private holdsBack({maxPerLayer}: ParticleEffect): boolean {
        let isFull = false;
        particlesOf(this.world).visitCrowds(({count}) => isFull ||= count >= MOST_PREVIEWED_PER_LAYER);
        return isFull && maxPerLayer > MOST_PREVIEWED_PER_LAYER;
    }

    private frame(effect: ParticleEffect): void {
        const camera = this._cameras.firstEntity();
        if (camera === undefined) return;
        const widthPerHeight = this.widthPerHeightOf(camera), isSettled = this._framedChanges !== this._shownChanges && this._ticksSinceChange >= TICKS_BEFORE_FRAMING_A_CHANGE;
        if (this._reach !== undefined && !isSettled && widthPerHeight === this._widthPerHeight) return;
        if (this._reach === undefined || isSettled) {
            this._reach = particleReachOf(this.world, effect);
            this._framedChanges = this._shownChanges;
        }
        this._widthPerHeight = widthPerHeight;
        if (particleEffectShowsMeshes(effect)) this.frameInSpace(camera, this._reach);
        else this.frameFlat(camera, this._reach);
    }

    private widthPerHeightOf(camera: Entity): number {
        const size = this.world.entityManager.getComponent<ScreenSize>(camera, ScreenSize);
        return size === undefined || size.x === 0 || size.y === 0 ? SQUARE : size.x / (size.y * SCREEN_UNIT_HEIGHT_PER_WIDTH);
    }

    private frameInSpace(camera: Entity, {min, max}: ParticleReach): void {
        const {entityManager} = this.world, orbit = fitOrbitCamera(VIEW_FROM, min, max, FIELD_OF_VIEW_DEGREES, this._widthPerHeight);
        if (entityManager.getComponent(camera, FieldOfView) === undefined) {
            entityManager.addComponent(camera, Object.assign(new FieldOfView(), {radians: degreesToRadians(FIELD_OF_VIEW_DEGREES)}));
        }
        this.place(camera, poseOfOrbitCamera({...orbit, distance: orbit.distance * ROOM_AROUND_REACH}));
    }

    private frameFlat(camera: Entity, {min, max}: ParticleReach): void {
        const {entityManager} = this.world, [x, y] = boundsCenter(min, max), settings = this.fittedView();
        if (entityManager.getComponent(camera, FieldOfView) !== undefined) entityManager.removeComponent(camera, FieldOfView);
        this.place(camera, {position: [x, y, 0], rotation: FLAT_ROTATION});
        if (settings === undefined) return;
        settings.fitWidthUnits = Math.max(LEAST_WIDTH_UNITS, (max[0] - min[0]) * ROOM_AROUND_REACH);
        settings.fitHeightUnits = Math.max(LEAST_HEIGHT_UNITS, (max[1] - min[1]) * ROOM_AROUND_REACH);
    }

    private place(camera: Entity, {position, rotation}: CameraPose): void {
        const {entityManager} = this.world;
        entityManager.setComponent(camera, new LocalPosition(...position));
        entityManager.setComponent(camera, new LocalRotation(...rotation));
    }

    private fittedView(): FittedView | undefined {
        const {resources} = this.world, type = resources.tryGet(HostedProject)?.game.registry.resourceByName(PIXEL_SETTINGS_TYPE_NAME)?.ctor;
        return type === undefined ? undefined : resources.tryGet(type) as unknown as FittedView | undefined;
    }
}
