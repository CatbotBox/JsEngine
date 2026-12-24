import {NULL_ENTITY, System} from "@jsengine/engine/core";
import type {Entity} from "@jsengine/engine/core";
import {HostedProject} from "@jsengine/engine/hostedWorlds";
import {Vec3} from "@jsengine/engine/math";
import {emitFrom, ParticleEmitter, particleEffectShowsMeshes, particlesOf, ParticleSystem} from "@jsengine/engine/particles";
import type {ParticleEffect, Particles} from "@jsengine/engine/particles";
import {Camera} from "@jsengine/engine/rendering";
import {FieldOfView} from "@jsengine/engine/rendering/3d";
import {LocalPosition, LocalRotation} from "@jsengine/engine/translation";
import {boundsCenter, degreesToRadians, focusOrbitCamera, poseOfOrbitCamera} from "../../../../model/editorCameraMath";
import type {CameraPose, OrbitCamera} from "../../../../model/editorCameraMath";
import {flows, particleReachOf} from "./particleReach";
import type {ParticleReach} from "./particleReach";
import {PreviewedEffect} from "./previewedEffect";

const PIXEL_SETTINGS_TYPE_NAME = "PixelRenderSettings";
const EMITTER_SPOT = Vec3.alloc();
const MS_PER_SECOND = 1000;
const PAUSE_BEFORE_REPEAT_MS = 400;
const TICKS_BEFORE_FRAMING_A_CHANGE = 20;
const MOST_REPLAYED_TICKS = 600;
const NOTHING_SHOWN = -1;
const LEAST_WIDTH_UNITS = 12;
const LEAST_HEIGHT_UNITS = 8;
const ROOM_AROUND_REACH = 1.15;
const FIELD_OF_VIEW_DEGREES = 40;
const VIEW_FROM: OrbitCamera = {pivot: [0, 0, 0], yawDegrees: -25, pitchDegrees: 18, distance: 10};
const FLAT_ROTATION: CameraPose["rotation"] = [0, 0, 0, 1];

interface FittedView {
    fitWidthUnits: number;
    fitHeightUnits: number;
}

export class ParticlePreviewSystem extends System {
    private readonly _cameras = this.createEntityQuery([Camera, LocalPosition, LocalRotation]);
    private readonly _emitter = new ParticleEmitter();
    private _particles!: Particles;
    private _shownChanges = NOTHING_SHOWN;
    private _framedChanges = NOTHING_SHOWN;
    private _restarts = 0;
    private _steps = 0;
    private _playedTicks = 0;
    private _ticksSinceChange = 0;
    private _emptyMs = 0;

    protected override onCreate(): void {
        this.world.getOrCreateSystem(ParticleSystem).enabled = false;
        this._particles = particlesOf(this.world);
    }

    onUpdate(): void {
        const previewed = this.world.resources.getOrCreate(PreviewedEffect), {effect} = previewed;
        if (effect === undefined) return;
        const isOpened = this._emitter.effect !== effect;
        if (isOpened) {
            this._emitter.effect = effect;
            this.restart();
        }
        if (previewed.changes !== this._shownChanges) this.replay(previewed.changes);
        else this._ticksSinceChange++;
        if (previewed.restarts !== this._restarts) {
            this._restarts = previewed.restarts;
            this.restart();
        }
        this.play(previewed, effect);
        previewed.aliveCount = this._particles.aliveCount();
        if (isOpened || this._framedChanges !== this._shownChanges && this._ticksSinceChange >= TICKS_BEFORE_FRAMING_A_CHANGE) this.frame(effect);
    }

    private play(previewed: PreviewedEffect, effect: ParticleEffect): void {
        if (!previewed.paused) {
            this.repeatWhenOver(effect);
            this.advance();
        }
        for (; this._steps < previewed.steps; this._steps++) this.advance();
    }

    private restart(): void {
        this._particles.clear();
        this._emitter.restart();
        this._playedTicks = 0;
        this._emptyMs = 0;
    }

    private replay(changes: number): void {
        const ticks = Math.min(this._playedTicks, MOST_REPLAYED_TICKS);
        this._shownChanges = changes;
        this._ticksSinceChange = 0;
        this.restart();
        for (let tick = 0; tick < ticks; tick++) this.advance();
    }

    private advance(): void {
        const {tickDeltaMs} = this.world.loopTiming;
        emitFrom(this._particles, this._emitter, NULL_ENTITY, EMITTER_SPOT, tickDeltaMs / MS_PER_SECOND);
        this._particles.step(tickDeltaMs);
        this._playedTicks++;
    }

    private repeatWhenOver(effect: ParticleEffect): void {
        const isOver = this._emitter.started && !flows(effect) && this._particles.aliveCount() === 0;
        this._emptyMs = isOver ? this._emptyMs + this.world.loopTiming.tickDeltaMs : 0;
        if (this._emptyMs >= PAUSE_BEFORE_REPEAT_MS) this.restart();
    }

    private frame(effect: ParticleEffect): void {
        const camera = this._cameras.firstEntity();
        if (camera === undefined) return;
        this._framedChanges = this._shownChanges;
        const reach = particleReachOf(this.world, effect);
        if (particleEffectShowsMeshes(effect)) this.frameInSpace(camera, reach);
        else this.frameFlat(camera, reach);
    }

    private frameInSpace(camera: Entity, {min, max}: ParticleReach): void {
        const {entityManager} = this.world;
        if (entityManager.getComponent(camera, FieldOfView) === undefined) {
            entityManager.addComponent(camera, Object.assign(new FieldOfView(), {radians: degreesToRadians(FIELD_OF_VIEW_DEGREES)}));
        }
        this.place(camera, poseOfOrbitCamera(focusOrbitCamera(VIEW_FROM, min, max, FIELD_OF_VIEW_DEGREES)));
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
