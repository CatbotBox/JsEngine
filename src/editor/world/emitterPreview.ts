import type {Entity, World} from "../../engine/core";
import {ComponentType} from "../../engine/core/componentType";
import {ParticleEmitter} from "../../engine/particles/particleEmitter";
import {Particles} from "../../engine/particles/particles";
import {untrackedComponentOf} from "../../engine/scene";
import {LocalToWorld} from "../../engine/translation/localToWorld";
import type {EmitterPreviewAction, EmitterPreviewState} from "../editorProtocol";
import {EmitterPlayback} from "../model/emitterPlayback";
import type {PlayedEmitter} from "../model/emitterPlayback";
import {MOST_PREVIEWED_PER_LAYER} from "../model/previewLimits";

const EMITTER_TYPE = ComponentType.of(ParticleEmitter);
const LOCAL_TO_WORLD_TYPE = ComponentType.of(LocalToWorld);
const FULL_SPEED = 1;

function isSameEmitter(played: PlayedEmitter, other: PlayedEmitter | undefined): boolean {
    return played.entity === other?.entity && played.emitter.effect === other.emitter.effect && played.emitter.followed === other.emitter.followed;
}

export class EmitterPreview {
    private _playback: EmitterPlayback | undefined;
    private _paused = false;
    private _gamesMostPerLayer = 0;
    private _reported: EmitterPreviewState = {emitters: 0, paused: false};

    public constructor(private readonly world: World, private readonly report: (state: EmitterPreviewState) => void) {
    }

    public get state(): EmitterPreviewState {
        return {emitters: this._playback?.emitters.length ?? 0, paused: this._paused};
    }

    public tick(selection: readonly Entity[], tickMs: number): void {
        this.follow(selection);
        if (!this._paused) this._playback?.play(tickMs);
        this.reportChange();
    }

    public control(action: EmitterPreviewAction): EmitterPreviewState {
        const playback = this._playback;
        if (playback === undefined) return this.state;
        if (action === "restart") playback.restart();
        else this._paused = action !== "play";
        if (action === "step") playback.step(this.world.loopTiming.tickDeltaMs);
        this.reportChange();
        return this.state;
    }

    public end(): void {
        this.clear();
        this.reportChange();
    }

    private clear(): void {
        const particles = this.world.resources.tryGet(Particles);
        if (particles !== undefined) {
            particles.clear();
            particles.timeScale = FULL_SPEED;
            if (this._playback !== undefined) particles.mostPerLayer = this._gamesMostPerLayer;
        }
        this._playback = undefined;
        this._paused = false;
    }

    private follow(selection: readonly Entity[]): void {
        const particles = this.world.resources.tryGet(Particles), selected = particles?.simulated === true ? selection.flatMap(entity => this.emitterOn(entity)) : [];
        const played = this._playback?.emitters ?? [];
        if (selected.length === played.length && played.every((emitter, index) => isSameEmitter(emitter, selected[index]))) return;
        this.clear();
        if (particles === undefined || selected.length === 0) return;
        this._gamesMostPerLayer = particles.mostPerLayer;
        particles.mostPerLayer = Math.min(particles.mostPerLayer, MOST_PREVIEWED_PER_LAYER);
        this._playback = new EmitterPlayback(particles);
        this._playback.open(selected);
    }

    private emitterOn(entity: Entity): readonly PlayedEmitter[] {
        const {world} = this, emitter = untrackedComponentOf<ParticleEmitter>(world, entity, EMITTER_TYPE);
        const placement = (): LocalToWorld | undefined => untrackedComponentOf<LocalToWorld>(world, entity, LOCAL_TO_WORLD_TYPE);
        if (emitter?.effect === undefined || placement() === undefined || !world.entityManager.isEnabled(entity)) return [];
        const {effect, followed} = emitter;
        return [{entity, emitter: Object.assign(new ParticleEmitter(), {effect, followed}), position: () => placement()!.position}];
    }

    private reportChange(): void {
        const {emitters, paused} = this.state;
        if (emitters === this._reported.emitters && paused === this._reported.paused) return;
        this._reported = {emitters, paused};
        this.report(this._reported);
    }
}
