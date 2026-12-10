import {BeforeTranslationSystemGroup, commandBufferOf, NULL_ENTITY, System} from "@jsengine/engine/core";
import type {Entity, SystemCtor} from "@jsengine/engine/core";
import {Input} from "@jsengine/engine/input";
import {UiFocus, UiOffset} from "@jsengine/engine/ui";
import type {InputEvent} from "@jsengine/engine/input";
import {MS_PER_SECOND, Quaternions, Vec} from "@jsengine/engine/math";
import {PrefabSpawner, requirePrefab} from "@jsengine/engine/scene";
import {LocalPosition, LocalRotation, LocalScale} from "@jsengine/engine/translation";
import {MarbleAttractRuns, MarbleConfig, MarblePhase, MarbleState, TitlePanel} from "../generated/config";
import type {TitleAttract} from "../generated/config";
import {attractPlaybackOf} from "./attractPlayback";
import type {AttractPlayback} from "./attractPlayback";
import {AttractMarble} from "./components";
import {ghostTrackOf, placeOnTrack} from "./ghostTrack";
import type {GhostTrack} from "./ghostTrack";
import {HiddenDuringAttract, LevelSelect, ShownDuringAttract} from "./menuComponents";
import {MARBLE_CONFIG_FILE} from "./sceneFlow";
import {MarbleTiltSystem} from "./tilt";
import {MarbleTitleSystem} from "./titleMenu";

const ATTRACT_PREFAB_FIELD = "MarbleConfig.attract.prefab";
const ATTRACT_RUNS_FILE = "assets/attractRuns.asset.json";
const NO_MS = 0;
const NO_TRACKS = 0;
const LEVEL_RAD = 0;
const NEXT_RUN = 1;
const TWICE = 2;
const WHOLE = 1;
const ROLLING_UNITS = 1e-6;
const ACROSS_SLOPE = 0;
const HIDDEN = false;
const SHOWN = true;
const NO_SPLITS = {};
const CENTRED = 0.5;
const WITH_DISABLED = {includeDisabled: true} as const;
const WITH_DISABLED_ENTITIES = {includeDisabled: true, includeEntity: true} as const;
const PANEL_ROWS = {write: {offset: UiOffset}};
const MARBLE_ROWS = {read: {marble: AttractMarble, scale: LocalScale}, write: {position: LocalPosition, rotation: LocalRotation}};

function wakesTitle(event: InputEvent, stickDeadzone: number): boolean {
    switch (event.type) {
        case "keyDown":
        case "text":
        case "pointerDown":
        case "pointerMove":
        case "wheel":
            return true;
        case "gamepadButton":
            return event.pressed;
        case "gamepadAxis":
            return Math.abs(event.value) >= stickDeadzone;
        default:
            return false;
    }
}

function clampedTiltRad(accelerationUnitsPerSecondSquared: number, gravityUnitsPerSecondSquared: number, tiltPerGravity: number, maxTiltRad: number): number {
    const tilt = tiltPerGravity * accelerationUnitsPerSecondSquared / gravityUnitsPerSecondSquared;
    return Math.max(-maxTiltRad, Math.min(maxTiltRad, tilt));
}

export class MarbleTitleAttractSystem extends System {
    private readonly _selects = this.createEntityQuery([LevelSelect]);
    private readonly _panels = this.createEntityQuery([LevelSelect, UiOffset]);
    private readonly _hiddenParts = this.createEntityQuery([HiddenDuringAttract]);
    private readonly _shownParts = this.createEntityQuery([ShownDuringAttract]);
    private readonly _marbles = this.createEntityQuery([AttractMarble, LocalScale, LocalPosition, LocalRotation]);
    private readonly _tracks: GhostTrack[] = [];
    private readonly _units = Vec.alloc3();
    private readonly _before = Vec.alloc3();
    private readonly _after = Vec.alloc3();
    private readonly _previousUnits = Vec.alloc3();
    private readonly _rollAxis = Vec.alloc3();
    private readonly _roll = Vec.alloc4();
    private readonly _rotation = Vec.alloc4();
    private _marble: Entity = NULL_ENTITY;
    private _shown = HIDDEN;
    private _cut = true;
    private _awakeAnchorY = CENTRED;
    private _focusBeforeSleep: Entity = NULL_ENTITY;
    private _refocus: Entity = NULL_ENTITY;
    private _config!: TitleAttract;

    protected override systemGroup() {
        return BeforeTranslationSystemGroup;
    }

    override updateBefore(): readonly SystemCtor<System>[] {
        return [MarbleTitleSystem, MarbleTiltSystem];
    }

    protected onCreate(): void {
        this.requireResourceForUpdate(MarbleConfig);
        this.requireResourceForUpdate(MarbleState);
        this.requireResourceForUpdate(MarbleAttractRuns);
        this.requireAnyForUpdate(this._selects);
        Quaternions.qFromAxisAngleInto(this._rotation, Vec.alloc3(ACROSS_SLOPE, WHOLE, ACROSS_SLOPE), LEVEL_RAD);
    }

    onUpdate(): void {
        const config = this.world.resources.get(MarbleConfig), attract = attractPlaybackOf(this.world);
        const state = this.world.resources.get(MarbleState);
        this._config = config.attract;
        attract.waking = false;
        if (state.phase !== MarblePhase.Title || state.titlePanel !== TitlePanel.None || state.settingsOpen) {
            this.stop(attract);
            return;
        }
        if (!this.world.entityManager.exists(this._marble)) {
            this.stop(attract);
            this.spawnMarble();
            return;
        }
        this.refocusAfterWaking();
        if (this.woken()) {
            this.stop(attract);
            return;
        }
        attract.idleMs += this.world.time.deltaTimeMs;
        if (!attract.playing && attract.idleMs >= this._config.startAfterMs) this.start(attract);
        if (attract.playing) this.play(attract, config);
    }

    private woken(): boolean {
        const events = this.world.resources.get(Input).events, deadzone = this._config.wakeStickDeadzone;
        for (let i = 0; i < events.length; i++) {
            if (wakesTitle(events[i], deadzone)) return true;
        }
        return false;
    }

    private spawnMarble(): void {
        const prefab = requirePrefab(this._config.prefab, ATTRACT_PREFAB_FIELD, MARBLE_CONFIG_FILE);
        this._marble = this.world.resources.get(PrefabSpawner).spawn(commandBufferOf(this.world), prefab).root;
        this._shown = HIDDEN;
    }

    private tracks(): readonly GhostTrack[] {
        if (this._tracks.length > NO_TRACKS) return this._tracks;
        const runs = this.world.resources.get(MarbleAttractRuns).runs;
        for (const name of this._config.runNames) {
            const run = runs.find(candidate => candidate.name === name);
            const track = run === undefined ? undefined : ghostTrackOf({...run, splits: NO_SPLITS});
            if (track === undefined) throw new Error(`MarbleConfig.attract.runNames in ${MARBLE_CONFIG_FILE} names "${name}", which ${ATTRACT_RUNS_FILE} does not hold as a readable run`);
            this._tracks.push(track);
        }
        return this._tracks;
    }

    private start(attract: AttractPlayback): void {
        if (this.tracks().length === NO_TRACKS) return;
        attract.playing = true;
        attract.runMs = NO_MS;
        attract.runIndex %= this._tracks.length;
        this._cut = true;
        this.sleepTitle();
    }

    private stop(attract: AttractPlayback): void {
        attract.idleMs = NO_MS;
        attract.tiltForwardRad = LEVEL_RAD;
        attract.tiltRightRad = LEVEL_RAD;
        if (attract.playing) {
            attract.runIndex = (attract.runIndex + NEXT_RUN) % Math.max(NEXT_RUN, this._tracks.length);
            attract.waking = true;
            this.wakeTitle();
        }
        attract.playing = false;
        this.show(HIDDEN);
    }

    private sleepTitle(): void {
        const focus = this.world.resources.getOrCreate(UiFocus);
        this._focusBeforeSleep = focus.focused;
        this._refocus = NULL_ENTITY;
        focus.blur();
        this.showParts(HIDDEN);
        this._panels.stream(PANEL_ROWS).consume(({offset}) => {
            this._awakeAnchorY = offset.anchorY;
            offset.anchorY = this._config.panelAnchorY;
        });
    }

    private wakeTitle(): void {
        this._refocus = this._focusBeforeSleep;
        this.showParts(SHOWN);
        this._panels.stream(PANEL_ROWS).consume(({offset}) => {
            offset.anchorY = this._awakeAnchorY;
        });
    }

    private showParts(awake: boolean): void {
        const buffer = commandBufferOf(this.world);
        this._hiddenParts.stream({}, WITH_DISABLED_ENTITIES).consume(({entity}) => {
            buffer.setEnabledState(entity, awake);
        });
        this._shownParts.stream({}, WITH_DISABLED_ENTITIES).consume(({entity}) => {
            buffer.setEnabledState(entity, !awake);
        });
    }

    private refocusAfterWaking(): void {
        const entity = this._refocus, entities = this.world.entityManager;
        if (entity === NULL_ENTITY || !entities.exists(entity) || !entities.isEnabled(entity)) return;
        this.world.resources.getOrCreate(UiFocus).focus(entity);
        this._refocus = NULL_ENTITY;
    }

    private play(attract: AttractPlayback, config: MarbleConfig): void {
        attract.runMs += this.world.time.deltaTimeMs;
        let track = this._tracks[attract.runIndex];
        if (attract.runMs > track.durationMs + this._config.holdAtGoalMs) {
            attract.runIndex = (attract.runIndex + NEXT_RUN) % this._tracks.length;
            attract.runMs = NO_MS;
            track = this._tracks[attract.runIndex];
            this._cut = true;
        }
        placeOnTrack(track, attract.runMs, this._units);
        this.tiltTowardAcceleration(attract, config, track);
        this._marbles.stream(MARBLE_ROWS, WITH_DISABLED).consume(this.placeMarble);
        this._cut = false;
        this.show(SHOWN);
    }

    private tiltTowardAcceleration(attract: AttractPlayback, config: MarbleConfig, track: GhostTrack): void {
        const windowMs = this._config.tiltWindowMs, windowSeconds = windowMs / MS_PER_SECOND;
        placeOnTrack(track, Math.max(NO_MS, attract.runMs - windowMs), this._before);
        placeOnTrack(track, attract.runMs + windowMs, this._after);
        const squared = windowSeconds * windowSeconds, gravity = config.gravityUnitsPerSecondSquared, gain = this._config.tiltPerGravity;
        const accelerationX = (Vec.x(this._after) - TWICE * Vec.x(this._units) + Vec.x(this._before)) / squared;
        const accelerationZ = (Vec.z(this._after) - TWICE * Vec.z(this._units) + Vec.z(this._before)) / squared;
        attract.tiltRightRad = clampedTiltRad(accelerationX, gravity, gain, config.maxTiltRad);
        attract.tiltForwardRad = clampedTiltRad(accelerationZ, gravity, gain, config.maxTiltRad);
    }

    private readonly placeMarble = (row: {marble: Readonly<Pick<AttractMarble, "radiusUnits">>; scale: Readonly<Pick<LocalScale, "x" | "y" | "z">>; position: LocalPosition; rotation: LocalRotation}): void => {
        if (!this._cut) this.roll(row.marble.radiusUnits * Math.max(row.scale.x, row.scale.y, row.scale.z));
        row.position.xyz = this._units;
        row.rotation.xyzw = this._rotation;
        Vec.copy(this._previousUnits, this._units);
    };

    private roll(radiusUnits: number): void {
        const movedX = Vec.x(this._units) - Vec.x(this._previousUnits), movedZ = Vec.z(this._units) - Vec.z(this._previousUnits);
        const distance = Math.hypot(movedX, movedZ);
        if (distance < ROLLING_UNITS) return;
        Vec.set3(this._rollAxis, movedZ / distance, ACROSS_SLOPE, -movedX / distance);
        Quaternions.qFromAxisAngleInto(this._roll, this._rollAxis, distance / radiusUnits);
        Quaternions.qMulInto(this._rotation, this._roll, this._rotation);
        Quaternions.qNormalizeInto(this._rotation, this._rotation);
    }

    private show(visible: boolean): void {
        if (visible === this._shown || !this.world.entityManager.exists(this._marble)) return;
        this._shown = visible;
        commandBufferOf(this.world).setEnabledState(this._marble, visible);
    }
}
