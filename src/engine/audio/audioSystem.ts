import type {Entity} from "../core/entity";
import {NULL_ENTITY} from "../core/entity";
import type {EntityCommandBuffer} from "../core/entityCommandBuffer";
import {EntityCommandBufferSystem} from "../core/entityCommandBufferSystem";
import {entityLabel} from "../core/entityLabel";
import {Unchanged} from "../core/entityQueryStream";
import type {EntityStreamOptions} from "../core/entityStreamOptions";
import {NO_ENDED_PLAY_SESSIONS, PlaySessions} from "../core/playSessions";
import {RootSystemGroup} from "../core/rootSystemGroup";
import {System} from "../core/system";
import {MAT4_ELEMENT} from "../math/mat4Layout";
import type {ReadonlyVec16} from "../math/types/vec";
import {asFloat32Array} from "../math/types/vec";
import {LocalToWorld} from "../translation/localToWorld";
import type {RWRow} from "../util/tokenUtils";
import type {AudioClip} from "./audioClip";
import {AudioListener} from "./audioListener";
import {NO_AUDIO_VOICE} from "./audioDefaults";
import {AudioOneShot} from "./audioOneShot";
import {AudioPlayback, UNKNOWN_BUS, unknownBusError} from "./audioPlayback";
import {AudioSource, NO_AUDIO_REQUEST, PLAY_AUDIO_REQUEST, STOP_AUDIO_REQUEST} from "./audioSource";
import {AfterPhysicsSystemGroup} from "../physics/afterPhysicsSystemGroup";
import {HostCommandPlaybackGroup} from "../hostCommands/hostCommandPlaybackGroup";
import {SimulationSystemGroup} from "../core/simulationSystemGroup";
import {TransformInterpolationCaptureSystem} from "../rendering/transformInterpolationCaptureSystem";
import type {SystemCtor} from "../core/system";


const NO_BUS = -1;
const UNSET_MARK = 0;
const FIRST_SLOT = 0;
const INITIAL_SLOT_CAPACITY = 16;
const SLOT_GROWTH_FACTOR = 2;
const ONE_SHOT_LOOPS = false;
const AUDIO_SOURCE_LABEL = "AudioSource";
const AUDIO_ONE_SHOT_LABEL = "AudioOneShot";
const LOOPING_SLOT = 1;
const NOT_LOOPING_SLOT = 0;

const LISTENER_COLUMNS = {read: {listener: AudioListener, transform: LocalToWorld}};
const SOURCE_COLUMNS = {write: {source: AudioSource}, optional: {transform: LocalToWorld}};
const ONE_SHOT_COLUMNS = {write: {oneShot: AudioOneShot}, optional: {transform: LocalToWorld}};
const ENTITY_ROWS: EntityStreamOptions<true> = {includeEntity: true};

type ListenerRow = RWRow<typeof LISTENER_COLUMNS.read, {}, {}, true>;
type SourceRow = RWRow<{}, typeof SOURCE_COLUMNS.write, typeof SOURCE_COLUMNS.optional, true>;
type OneShotRow = RWRow<{}, typeof ONE_SHOT_COLUMNS.write, typeof ONE_SHOT_COLUMNS.optional, true>;

interface VoiceSettings {
    readonly volume: number;
    readonly bus: string;
    readonly spatial: boolean;
    readonly minDistanceUnits: number;
    readonly maxDistanceUnits: number;
}

function grownFloat64(values: Float64Array, capacity: number): Float64Array {
    const grown = new Float64Array(capacity);
    grown.set(values);
    return grown;
}

export class AudioSystem extends System {
    private readonly listeners = this.createEntityQuery([AudioListener, LocalToWorld]);
    private readonly sources = this.createEntityQuery([AudioSource]);
    private readonly oneShots = this.createEntityQuery([AudioOneShot]);
    private readonly changedListeners: EntityStreamOptions = {filterLastUpdated: UNSET_MARK};
    private readonly changedSources: EntityStreamOptions<true> = {includeEntity: true, filterLastUpdated: UNSET_MARK};
    private readonly slotOf = new Map<Entity, number>();
    private readonly freeSlots: number[] = [];
    private readonly slotEntities: Entity[] = [];
    private readonly slotClips: (AudioClip | undefined)[] = [];
    private voices: Float64Array = new Float64Array(INITIAL_SLOT_CAPACITY);
    private sentBuses: Float64Array = new Float64Array(INITIAL_SLOT_CAPACITY);
    private sentGains: Float64Array = new Float64Array(INITIAL_SLOT_CAPACITY);
    private sentPans: Float64Array = new Float64Array(INITIAL_SLOT_CAPACITY);
    private sentRates: Float64Array = new Float64Array(INITIAL_SLOT_CAPACITY);
    private sentLoops: Float64Array = new Float64Array(INITIAL_SLOT_CAPACITY);
    private slotCount = FIRST_SLOT;
    private listenerEntity: Entity = NULL_ENTITY;
    private suspended = false;
    private seenEndedSessions = NO_ENDED_PLAY_SESSIONS;
    private sourcesForgotten = false;
    private _playback: AudioPlayback | undefined;
    private _commandBuffer: EntityCommandBuffer | undefined;

    protected override systemGroup() {
        return RootSystemGroup;
    }

    override updateAfter(): readonly SystemCtor<System>[] {
        return [SimulationSystemGroup, AfterPhysicsSystemGroup];
    }

    override updateBefore(): readonly SystemCtor<System>[] {
        return [TransformInterpolationCaptureSystem, HostCommandPlaybackGroup, EntityCommandBufferSystem];
    }

    protected override onCreate(): void {
        const resources = this.world.resources;
        this._commandBuffer = this.world.getOrCreateSystem(EntityCommandBufferSystem).getEntityCommandBuffer();
        this._playback = resources.getOrCreate(AudioPlayback);
        this._playback.refresh(resources);
        this.seenEndedSessions = this.endedSessions();
    }

    override onEnable(): void {
        const sessionEnded = this.endedSessions() !== this.seenEndedSessions;
        if (!this.suspended && !sessionEnded) return;
        this.suspended = false;
        this.playback.refresh(this.world.resources);
        if (sessionEnded) this.startNewSession();
        else this.playback.recordResume();
    }

    override onDisable(): void {
        this.suspended = true;
        const playback = this.playback;
        playback.refresh(this.world.resources);
        playback.recordSuspend();
        playback.playBack();
    }

    protected override onDestroy(): void {
        const playback = this.playback;
        playback.refresh(this.world.resources);
        playback.recordStopAll();
        playback.playBack();
        playback.close();
        this.world.resources.remove(AudioPlayback);
        this._playback = undefined;
        this.forgetSources();
        this.listenerEntity = NULL_ENTITY;
    }

    onUpdate(): void {
        const playback = this.playback;
        playback.refresh(this.world.resources);
        if (this.endedSessions() !== this.seenEndedSessions) this.startNewSession();
        const mark = this.sourcesForgotten ? UNSET_MARK : this.lastUpdateStamp;
        this.sourcesForgotten = false;
        playback.syncBusGains();
        const everySource = this.refreshListener(mark);
        this.changedSources.filterLastUpdated = mark;
        this.sources.stream(SOURCE_COLUMNS, everySource ? ENTITY_ROWS : this.changedSources).consume(this.visitSource);
        if (this.sourcesRestructuredSince(mark)) this.sweepLostSources();
        if (this.oneShots.hasEntity()) this.oneShots.stream(ONE_SHOT_COLUMNS, ENTITY_ROWS).consume(this.playOneShotEntity);
    }

    private endedSessions(): number {
        return this.world.resources.tryGet(PlaySessions)?.endedCount ?? NO_ENDED_PLAY_SESSIONS;
    }

    private startNewSession(): void {
        this.seenEndedSessions = this.endedSessions();
        const playback = this.playback;
        playback.recordStopAll();
        playback.recordResume();
        this.forgetSources();
        this.sourcesForgotten = true;
    }

    private forgetSources(): void {
        this.slotOf.clear();
        this.freeSlots.length = 0;
        this.slotEntities.length = 0;
        this.slotClips.length = 0;
        this.slotCount = FIRST_SLOT;
    }

    private get commandBuffer(): EntityCommandBuffer {
        const buffer = this._commandBuffer;
        if (buffer === undefined) throw new Error("AudioSystem was used before it was created");
        return buffer;
    }

    private get playback(): AudioPlayback {
        const playback = this._playback;
        if (playback === undefined) throw new Error("AudioSystem was used after it was destroyed");
        return playback;
    }

    private refreshListener(mark: number): boolean {
        if (!this.listenersChangedSince(mark)) return false;
        this.listenerEntity = NULL_ENTITY;
        this.listeners.stream(LISTENER_COLUMNS, ENTITY_ROWS).consume(this.readListener);
        if (this.listenerEntity === NULL_ENTITY) this.playback.clearListener();
        return true;
    }

    private listenersChangedSince(mark: number): boolean {
        for (const archetype of this.listeners.archetypes) if (archetype.lastStructuralChangeStamp >= mark) return true;
        this.changedListeners.filterLastUpdated = mark;
        return this.listeners.stream(LISTENER_COLUMNS, this.changedListeners).hasAny();
    }

    private readonly readListener = ({entity, listener, transform}: ListenerRow): void => {
        if (this.listenerEntity !== NULL_ENTITY) {
            throw new Error(`AudioListener: ${entityLabel(this.world, this.listenerEntity)} and ${entityLabel(this.world, entity)} both listen; keep one AudioListener enabled`);
        }
        this.listenerEntity = entity;
        this.playback.setListener(asFloat32Array(transform.matrix), listener.ignoreZ);
    };

    private readonly visitSource = ({entity, source, transform}: SourceRow): typeof Unchanged => {
        let slot = this.slotOf.get(entity);
        const firstSeen = slot === undefined;
        if (slot === undefined) slot = this.allocateSlot(entity);
        const request = source.pendingRequest;
        if (request !== NO_AUDIO_REQUEST) source.clearRequest();
        const clip = source.clip;
        if (request === STOP_AUDIO_REQUEST) {
            this.stopVoice(slot);
        } else if (request === PLAY_AUDIO_REQUEST && clip !== undefined) {
            this.stopVoice(slot);
            this.startVoice(slot, entity, source, clip, transform?.matrix);
        } else if (firstSeen) {
            if (source.playOnEnable && clip !== undefined) this.startVoice(slot, entity, source, clip, transform?.matrix);
        } else if (this.voices[slot] !== NO_AUDIO_VOICE) {
            if (clip !== this.slotClips[slot]) this.stopVoice(slot);
            else this.updateVoice(slot, entity, source, transform?.matrix);
        }
        return Unchanged;
    };

    private readonly playOneShotEntity = ({entity, oneShot, transform}: OneShotRow): typeof Unchanged => {
        const clip = oneShot.clip;
        if (clip !== undefined) {
            const playback = this.playback;
            const bus = this.prepareVoice(entity, oneShot, transform?.matrix, AUDIO_ONE_SHOT_LABEL);
            playback.playVoice(clip, oneShot.whenNotLoaded, bus, playback.voiceGain, playback.voicePan, oneShot.pitch, ONE_SHOT_LOOPS);
        }
        this.commandBuffer.removeComponent(entity, AudioOneShot);
        return Unchanged;
    };

    private prepareVoice(entity: Entity, settings: VoiceSettings, matrixOrUndefined: ReadonlyVec16 | undefined, componentName: string): number {
        const playback = this.playback;
        const bus = playback.busIndexOf(settings.bus);
        if (bus === UNKNOWN_BUS) throw unknownBusError(`${componentName} on ${entityLabel(this.world, entity)}`, settings.bus);
        if (!settings.spatial) {
            playback.computeFlatVoice(settings.volume);
            return bus;
        }
        if (matrixOrUndefined === undefined) throw new Error(`${componentName} on ${entityLabel(this.world, entity)} is spatial but has no LocalToWorld; give it a transform or turn spatial off`);
        const matrix = asFloat32Array(matrixOrUndefined);
        playback.computeSpatialVoice(settings.volume, matrix[MAT4_ELEMENT.m03], matrix[MAT4_ELEMENT.m13], matrix[MAT4_ELEMENT.m23], settings.minDistanceUnits, settings.maxDistanceUnits);
        return bus;
    }

    private startVoice(slot: number, entity: Entity, source: AudioSource, clip: AudioClip, matrixOrUndefined: ReadonlyVec16 | undefined): void {
        const playback = this.playback;
        const bus = this.prepareVoice(entity, source, matrixOrUndefined, AUDIO_SOURCE_LABEL);
        const voice = playback.playVoice(clip, source.whenNotLoaded, bus, playback.voiceGain, playback.voicePan, source.pitch, source.loop);
        if (voice === NO_AUDIO_VOICE) return;
        this.voices[slot] = voice;
        this.slotClips[slot] = clip;
        this.rememberSent(slot, bus, playback.voiceGain, playback.voicePan, source.pitch, source.loop);
    }

    private updateVoice(slot: number, entity: Entity, source: AudioSource, matrixOrUndefined: ReadonlyVec16 | undefined): void {
        const playback = this.playback;
        const bus = this.prepareVoice(entity, source, matrixOrUndefined, AUDIO_SOURCE_LABEL);
        const gain = playback.voiceGain, pan = playback.voicePan, rate = source.pitch, loop = source.loop;
        if (this.sentBuses[slot] === bus && this.sentGains[slot] === gain && this.sentPans[slot] === pan && this.sentRates[slot] === rate
            && this.sentLoops[slot] === (loop ? LOOPING_SLOT : NOT_LOOPING_SLOT)) return;
        playback.recordUpdate(this.voices[slot], bus, gain, pan, rate, loop);
        this.rememberSent(slot, bus, gain, pan, rate, loop);
    }

    private rememberSent(slot: number, bus: number, gain: number, pan: number, rate: number, loop: boolean): void {
        this.sentBuses[slot] = bus;
        this.sentGains[slot] = gain;
        this.sentPans[slot] = pan;
        this.sentRates[slot] = rate;
        this.sentLoops[slot] = loop ? LOOPING_SLOT : NOT_LOOPING_SLOT;
    }

    private stopVoice(slot: number): void {
        const voice = this.voices[slot];
        if (voice === NO_AUDIO_VOICE) return;
        this.playback.recordStop(voice);
        this.voices[slot] = NO_AUDIO_VOICE;
        this.slotClips[slot] = undefined;
    }

    private sourcesRestructuredSince(mark: number): boolean {
        for (const archetype of this.sources.archetypes) if (archetype.lastStructuralChangeStamp >= mark) return true;
        return false;
    }

    private sweepLostSources(): void {
        const entityManager = this.entityManager;
        for (let slot = FIRST_SLOT; slot < this.slotCount; slot++) {
            const entity = this.slotEntities[slot];
            if (entity === NULL_ENTITY) continue;
            if (entityManager.exists(entity) && entityManager.isEnabled(entity) && entityManager.hasComponent(entity, AudioSource)) continue;
            this.stopVoice(slot);
            this.freeSlot(slot);
        }
    }

    private allocateSlot(entity: Entity): number {
        let slot = this.freeSlots.pop();
        if (slot === undefined) {
            slot = this.slotCount++;
            if (slot >= this.voices.length) this.growSlots(this.voices.length * SLOT_GROWTH_FACTOR);
        }
        this.slotOf.set(entity, slot);
        this.slotEntities[slot] = entity;
        this.slotClips[slot] = undefined;
        this.voices[slot] = NO_AUDIO_VOICE;
        this.sentBuses[slot] = NO_BUS;
        return slot;
    }

    private freeSlot(slot: number): void {
        this.slotOf.delete(this.slotEntities[slot]);
        this.slotEntities[slot] = NULL_ENTITY;
        this.slotClips[slot] = undefined;
        this.freeSlots.push(slot);
    }

    private growSlots(capacity: number): void {
        this.voices = grownFloat64(this.voices, capacity);
        this.sentBuses = grownFloat64(this.sentBuses, capacity);
        this.sentGains = grownFloat64(this.sentGains, capacity);
        this.sentPans = grownFloat64(this.sentPans, capacity);
        this.sentRates = grownFloat64(this.sentRates, capacity);
        this.sentLoops = grownFloat64(this.sentLoops, capacity);
    }
}
