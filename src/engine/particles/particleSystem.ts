import {EntityCommandBufferSystem} from "../core/entityCommandBufferSystem";
import {BeforeTranslationSystemGroup} from "../core/beforeTranslationSystemGroup";
import type {Entity} from "../core/entity";
import {NetworkRoles} from "../core/networkRoles";
import {System} from "../core/system";
import type {SystemCtor} from "../core/system";
import {Vec} from "../math/types/vec";
import type {ReadonlyVec3} from "../math/types/vec";
import {MS_PER_SECOND} from "../math/units";
import {AfterPhysicsSystemGroup} from "../physics/afterPhysicsSystemGroup";
import {ActiveScene, NO_SCENE_ID} from "../scene/sceneInstance";
import {LocalToWorld} from "../translation/localToWorld";
import {LocalToWorldSystem} from "../translation/localToWorldSystem";
import {TranslationSystemGroup} from "../translation/translationSystemGroup";
import {ParticleEmitter} from "./particleEmitter";
import {particlesOf} from "./particles";
import type {Particles} from "./particles";

const EMITTER_ROWS = {read: {localToWorld: LocalToWorld}, write: {emitter: ParticleEmitter}};
const WITH_ENTITIES = {includeEntity: true} as const;
const NOTHING_DUE = 0;

export function emitFrom(particles: Particles, emitter: ParticleEmitter, entity: Entity, position: ReadonlyVec3, seconds: number): void {
    const {effect, dueByLayer} = emitter, options = emitter.followed ? {follow: entity} : {};
    if (effect === undefined) return;
    if (!emitter.playing) {
        emitter.restart();
        return;
    }
    const x = Vec.x(position), y = Vec.y(position), z = Vec.z(position);
    if (!emitter.started) particles.burst(effect, x, y, z, options);
    emitter.started = true;
    for (let index = 0; index < effect.layers.length; index++) {
        const due = (dueByLayer[index] ?? NOTHING_DUE) + effect.layers[index].perSecond * seconds, count = Math.floor(due);
        dueByLayer[index] = due - count;
        particles.emit(effect, index, count, x, y, z, options);
    }
}

export class ParticleSystem extends System {
    private readonly _emitters = this.createEntityQuery([ParticleEmitter, LocalToWorld]);
    private _particles!: Particles;
    private _sceneId = NO_SCENE_ID;

    override networkRoles(): NetworkRoles {
        return NetworkRoles.Client;
    }

    override updateAfter(): readonly SystemCtor<System>[] {
        return [BeforeTranslationSystemGroup, TranslationSystemGroup, AfterPhysicsSystemGroup];
    }

    override updateBefore(): readonly SystemCtor<System>[] {
        return [EntityCommandBufferSystem];
    }

    protected override onCreate(): void {
        this.world.ensureSystemExists(LocalToWorldSystem);
        this._particles = particlesOf(this.world);
        this._particles.simulated = true;
    }

    protected override onDestroy(): void {
        this._particles.simulated = false;
        this._particles.clear();
    }

    onUpdate(): void {
        this.clearAfterSceneChange();
        this.advance(this.world.time.deltaTimeMs);
    }

    public advance(milliseconds: number): void {
        this.emit(milliseconds * this._particles.timeScale / MS_PER_SECOND);
        this._particles.step(milliseconds);
    }

    private clearAfterSceneChange(): void {
        const sceneId = this.world.resources.tryGet(ActiveScene)?.sceneId ?? NO_SCENE_ID;
        if (sceneId !== this._sceneId) this._particles.clear();
        this._sceneId = sceneId;
    }

    private emit(seconds: number): void {
        this._emitters.stream(EMITTER_ROWS, WITH_ENTITIES).consume(({entity, localToWorld, emitter}) => emitFrom(this._particles, emitter, entity, localToWorld.position, seconds));
    }
}

export const PARTICLE_SYSTEMS: readonly SystemCtor<System>[] = [ParticleSystem];
