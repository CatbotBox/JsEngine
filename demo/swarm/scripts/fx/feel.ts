import {BeforeTranslationSystemGroup, commandBufferOf, NULL_ENTITY, Resource, System} from "@jsengine/engine/core";
import type {Entity, SystemCtor, World} from "@jsengine/engine/core";
import {GhostOwner, localGhostOwnerOf, NO_GHOST_OWNER, PredictedSimulationGroup} from "@jsengine/engine/network";
import {AfterPhysicsSystemGroup, SphereCollider} from "@jsengine/engine/physics";
import {Camera, CellsRenderBackend, SCREEN_UNIT_HEIGHT_PER_WIDTH, TextSprite, WHITE_RGB} from "@jsengine/engine/rendering";
import type {TextColor} from "@jsengine/engine/rendering";
import {Sprite, SpriteImage} from "@jsengine/engine/rendering/2d";
import {LocalPosition} from "@jsengine/engine/translation";
import {PrefabSpawner, requirePrefab} from "@jsengine/engine/scene";
import {formatHudText} from "@jsengine/engine/ui";
import type {HudValues} from "@jsengine/engine/ui";
import {Enemy, ScorePopup, Ship} from "../components";
import {SwarmConfig, SwarmPhase, SwarmState} from "../../generated/config";
import type {ComboConfig, ShakeKick} from "../../generated/config";
import {isConnectedClient, isNetworked, presentsEffects, simulationStepMs, SWARM_CONFIG_FILE} from "../session";
import {SwarmGameFlowSystem} from "../flow/gameFlow";
import {ShipContactSystem} from "../combat/combat";
import {EnemyLookSystem} from "./observedEffects";
import {killPointsOf} from "../flow/runOptions";

const FIRST_MULTIPLIER = 1;
const UNSCALED = 1;
const NO_SHAKE = 0;
const NO_OFFSET = 0;
const NO_COMBO = 0;
const NO_KILLS = 0;
const NO_RADIUS = 0;
const RGBA_BYTES = 4;
const ALPHA_OFFSET = 3;
const GREEN_OFFSET = 1;
const BLUE_OFFSET = 2;
const TRANSPARENT_ALPHA = 0;
const FULL_CHANNEL = 255;
const GOLDEN_ANGLE_RAD = Math.PI * (3 - Math.sqrt(5));
const NOT_FOUND = -1;
const POPUP_PREFAB_FIELD = "SwarmConfig.feel.popups.prefab";
const CAMERA_ROWS = {write: {position: LocalPosition}};
const OWN_SHIP_ROWS = {read: {position: LocalPosition}, optional: {owner: GhostOwner}};
const WITH_ENTITIES = {includeEntity: true} as const;

export const KillCause = {
    Shot: "shot",
    Bomb: "bomb",
} as const;

export type KillCause = typeof KillCause[keyof typeof KillCause];

export const PopupAnchor = {
    World: "world",
    LocalShip: "localShip",
} as const;

export type PopupAnchor = typeof PopupAnchor[keyof typeof PopupAnchor];

export class KillEffects extends Resource {
    public readonly popupAnchors: PopupAnchor[] = [];
    public readonly popupXs: number[] = [];
    public readonly popupYs: number[] = [];
    public readonly popupTexts: string[] = [];
    public readonly popupColors: TextColor[] = [];

    public get pendingPopups(): number {
        return this.popupTexts.length;
    }

    public queuePopup(anchor: PopupAnchor, x: number, y: number, text: string, color: TextColor): void {
        this.popupAnchors.push(anchor);
        this.popupXs.push(x);
        this.popupYs.push(y);
        this.popupTexts.push(text);
        this.popupColors.push(color);
    }

    public clearPopups(): void {
        this.popupAnchors.length = 0;
        this.popupXs.length = 0;
        this.popupYs.length = 0;
        this.popupTexts.length = 0;
        this.popupColors.length = 0;
    }
}

export class HitFlashes extends Resource {
    public readonly entities: Entity[] = [];
    public readonly remainingMs: number[] = [];
    private readonly _silhouettes = new WeakMap<SpriteImage, SpriteImage>();
    private readonly _restImages = new WeakMap<SpriteImage, SpriteImage>();

    public isFlashImage(image: SpriteImage | undefined): boolean {
        return image !== undefined && this._restImages.has(image);
    }

    public restImageOf(image: SpriteImage): SpriteImage {
        return this._restImages.get(image) ?? image;
    }

    public flash(entity: Entity, sprite: Sprite, durationMs: number): void {
        const image = sprite.image;
        if (image !== undefined && !this.isFlashImage(image)) sprite.image = this.silhouetteOf(image);
        sprite.tint = WHITE_RGB;
        const index = this.entities.indexOf(entity);
        if (index !== NOT_FOUND) {
            this.remainingMs[index] = durationMs;
            return;
        }
        this.entities.push(entity);
        this.remainingMs.push(durationMs);
    }

    public removeAt(index: number): void {
        const last = this.entities.length - 1;
        this.entities[index] = this.entities[last];
        this.remainingMs[index] = this.remainingMs[last];
        this.entities.length = last;
        this.remainingMs.length = last;
    }

    private silhouetteOf(image: SpriteImage): SpriteImage {
        const cached = this._silhouettes.get(image);
        if (cached !== undefined) return cached;
        const rgba = image.rgba.slice();
        for (let i = 0; i < rgba.length; i += RGBA_BYTES) {
            if (rgba[i + ALPHA_OFFSET] === TRANSPARENT_ALPHA) continue;
            rgba[i] = FULL_CHANNEL;
            rgba[i + GREEN_OFFSET] = FULL_CHANNEL;
            rgba[i + BLUE_OFFSET] = FULL_CHANNEL;
        }
        const silhouette = SpriteImage.fromPixels(image.sizeX, image.sizeY, rgba);
        this._silhouettes.set(image, silhouette);
        this._restImages.set(silhouette, image);
        return silhouette;
    }
}

export function comboMultiplierOf(combo: number, config: ComboConfig): number {
    let multiplier = FIRST_MULTIPLIER;
    for (const kills of config.tierKills) if (combo >= kills) multiplier++;
    return Math.min(multiplier, config.maxMultiplier);
}

export function startHitStop(state: SwarmState, durationMs: number): void {
    state.hitStopRemainingMs = Math.max(state.hitStopRemainingMs, durationMs);
}

function shakeAmplitudeNow(state: SwarmState): number {
    return state.shakeRemainingMs > 0 ? state.shakeAmplitudeUnits * state.shakeRemainingMs / state.shakeDurationMs : NO_SHAKE;
}

export function startShake(state: SwarmState, kick: ShakeKick): void {
    if (kick.durationMs <= 0 || kick.amplitudeUnits < shakeAmplitudeNow(state)) return;
    state.shakeAmplitudeUnits = kick.amplitudeUnits;
    state.shakeDurationMs = kick.durationMs;
    state.shakeRemainingMs = kick.durationMs;
}

export function breakCombo(state: SwarmState): void {
    state.combo = NO_COMBO;
    state.comboRemainingMs = 0;
}

function queuePopupText(world: World, anchor: PopupAnchor, x: number, y: number, format: string, values: HudValues, color: TextColor): void {
    world.resources.getOrCreate(KillEffects).queuePopup(anchor, x, y, formatHudText(format, values), color);
}

export function presentKillPopup(world: World, enemy: Enemy, multiplier: number, x: number, y: number): void {
    const popups = world.resources.get(SwarmConfig).feel.popups;
    if (enemy.points < popups.minKillPoints) return;
    queuePopupText(world, PopupAnchor.World, x, y, popups.killFormat, {points: killPointsOf(world, enemy.points, multiplier), multiplier}, popups.killColor);
}

export function presentComboTier(world: World, combo: number, multiplier: number): void {
    const popups = world.resources.get(SwarmConfig).feel.popups;
    queuePopupText(world, PopupAnchor.LocalShip, NO_OFFSET, popups.comboOffsetYUnits, popups.comboFormat, {multiplier, combo}, popups.comboColor);
}

export function presentBombPopup(world: World, points: number, kills: number, x: number, y: number): void {
    if (kills <= NO_KILLS) return;
    const popups = world.resources.get(SwarmConfig).feel.popups;
    queuePopupText(world, PopupAnchor.World, x, y + popups.bombOffsetYUnits, popups.bombFormat, {points, kills}, popups.bombColor);
}

export function isBigKill(world: World, entity: Entity, enemy: Enemy): boolean {
    const radius = world.entityManager.getComponent<SphereCollider>(entity, SphereCollider)?.radiusUnits ?? NO_RADIUS;
    return enemy.armour > 0 || radius >= world.resources.get(SwarmConfig).feel.hitStop.bossMinRadiusUnits;
}

export function scoreKill(world: World, state: SwarmState, entity: Entity, enemy: Enemy, cause: KillCause): number {
    const feel = world.resources.get(SwarmConfig).feel;
    const multiplierBefore = comboMultiplierOf(state.combo, feel.combo);
    state.combo++;
    state.comboRemainingMs = feel.combo.windowMs;
    if (state.combo > state.bestCombo) state.bestCombo = state.combo;
    const multiplier = comboMultiplierOf(state.combo, feel.combo);
    const points = killPointsOf(world, enemy.points, multiplier);
    state.score += points;
    state.kills++;
    if (!presentsEffects(world)) return points;
    if (multiplier > multiplierBefore) presentComboTier(world, state.combo, multiplier);
    const position = world.entityManager.getComponent<LocalPosition>(entity, LocalPosition);
    if (cause === KillCause.Shot && position !== undefined) presentKillPopup(world, enemy, multiplier, position.x, position.y);
    if (isBigKill(world, entity, enemy)) startHitStop(state, feel.hitStop.bigKillMs);
    return points;
}

export class GameFeelSystem extends System {
    private _cameras = this.createEntityQuery([Camera, LocalPosition]);
    private _shakeSteps = 0;
    private _appliedX = NO_SHAKE;
    private _appliedY = NO_SHAKE;
    private _shakenCamera: Entity = NULL_ENTITY;

    protected override systemGroup() {
        return BeforeTranslationSystemGroup;
    }

    override updateAfter(): readonly SystemCtor<System>[] {
        return [SwarmGameFlowSystem];
    }

    override updateBefore(): readonly SystemCtor<System>[] {
        return [PredictedSimulationGroup];
    }

    protected onCreate(): void {
        this.requireResourceForUpdate(SwarmState);
        this.requireResourceForUpdate(SwarmConfig);
    }

    onUpdate(): void {
        const state = this.world.resources.get(SwarmState);
        const feel = this.world.resources.get(SwarmConfig).feel;
        const realMs = this.world.time.deltaTimeMs;
        if (!isNetworked(this.world)) {
            state.simulationTimeScale = state.hitStopRemainingMs > 0 ? feel.hitStop.timeScale : UNSCALED;
            state.hitStopRemainingMs = Math.max(0, state.hitStopRemainingMs - realMs);
        }
        if (!isConnectedClient(this.world) && state.phase === SwarmPhase.Playing) {
            state.runTimeMs += realMs;
            this.advanceCombo(state, simulationStepMs(this.world));
        }
        if (presentsEffects(this.world)) this.shakeCamera(state, realMs);
    }

    private advanceCombo(state: SwarmState, stepMs: number): void {
        if (state.combo === NO_COMBO) return;
        state.comboRemainingMs -= stepMs;
        if (state.comboRemainingMs <= 0) breakCombo(state);
    }

    private shakeCamera(state: SwarmState, realMs: number): void {
        state.shakeRemainingMs = Math.max(0, state.shakeRemainingMs - realMs);
        const amplitude = shakeAmplitudeNow(state);
        this._shakeSteps = amplitude > NO_SHAKE ? this._shakeSteps + 1 : 0;
        const angle = this._shakeSteps * GOLDEN_ANGLE_RAD;
        let x = amplitude * Math.cos(angle), y = amplitude * Math.sin(angle);
        if (this.world.resources.tryGet(CellsRenderBackend) !== undefined) {
            x = Math.round(x);
            y = Math.round(y / SCREEN_UNIT_HEIGHT_PER_WIDTH) * SCREEN_UNIT_HEIGHT_PER_WIDTH;
        }
        state.shakeOffsetX = x;
        state.shakeOffsetY = y;
        if (x === this._appliedX && y === this._appliedY) return;
        this._cameras.stream(CAMERA_ROWS, WITH_ENTITIES).consume(({entity, position}) => {
            if (entity !== this._shakenCamera) {
                this._shakenCamera = entity;
                this._appliedX = NO_SHAKE;
                this._appliedY = NO_SHAKE;
            }
            position.x += x - this._appliedX;
            position.y += y - this._appliedY;
        });
        this._appliedX = x;
        this._appliedY = y;
    }
}

export class HitFlashSystem extends System {
    protected override systemGroup() {
        return BeforeTranslationSystemGroup;
    }

    override updateAfter(): readonly SystemCtor<System>[] {
        return [EnemyLookSystem];
    }

    protected onCreate(): void {
        this.requireResourceForUpdate(SwarmConfig);
        this.requireResourceForUpdate(HitFlashes);
    }

    onUpdate(): void {
        const flashes = this.world.resources.get(HitFlashes);
        if (flashes.entities.length === 0) return;
        const stepMs = simulationStepMs(this.world), entities = this.world.entityManager;
        for (let i = flashes.entities.length - 1; i >= 0; i--) {
            flashes.remainingMs[i] -= stepMs;
            if (flashes.remainingMs[i] > 0) continue;
            const entity = flashes.entities[i];
            flashes.removeAt(i);
            const sprite = entities.getComponent<Sprite>(entity, Sprite), enemy = entities.getComponent<Enemy>(entity, Enemy);
            if (sprite === undefined || enemy === undefined) continue;
            if (sprite.image !== undefined) sprite.image = flashes.restImageOf(sprite.image);
            sprite.tint = enemy.woundedTint;
        }
    }
}

export class ScorePopupSystem extends System {
    private _popups = this.createEntityQuery([ScorePopup]);
    private _ships = this.createEntityQuery([Ship, LocalPosition]);
    private _localOwner = NO_GHOST_OWNER;
    private _shipX = NO_OFFSET;
    private _shipY = NO_OFFSET;

    protected override systemGroup() {
        return AfterPhysicsSystemGroup;
    }

    override updateAfter(): readonly SystemCtor<System>[] {
        return [ShipContactSystem];
    }

    protected onCreate(): void {
        this.requireResourceForUpdate(SwarmConfig);
        this.requireResourceForUpdate(KillEffects);
    }

    onUpdate(): void {
        const effects = this.world.resources.get(KillEffects);
        if (effects.pendingPopups === 0) return;
        const config = this.world.resources.get(SwarmConfig).feel.popups;
        const prefab = requirePrefab(config.prefab, POPUP_PREFAB_FIELD, SWARM_CONFIG_FILE);
        const spawner = this.world.resources.get(PrefabSpawner), buffer = commandBufferOf(this.world);
        this.findLocalShip();
        let live = this._popups.enabledEntityCount();
        for (let i = 0; i < effects.pendingPopups && live < config.maxLive; i++) {
            const anchoredToShip = effects.popupAnchors[i] === PopupAnchor.LocalShip;
            const spawned = spawner.spawn(buffer, prefab);
            const text = spawned.rootComponent(TextSprite);
            text.image = [effects.popupTexts[i]];
            text.foreground = effects.popupColors[i];
            const position = spawned.rootComponent(LocalPosition);
            position.x = effects.popupXs[i] + (anchoredToShip ? this._shipX : NO_OFFSET);
            position.y = effects.popupYs[i] + (anchoredToShip ? this._shipY : NO_OFFSET);
            live++;
        }
        effects.clearPopups();
    }

    private findLocalShip(): void {
        this._localOwner = localGhostOwnerOf(this.world);
        this._ships.stream(OWN_SHIP_ROWS).consume(({position, owner}) => {
            if ((owner?.connectionId ?? NO_GHOST_OWNER) !== this._localOwner) return;
            this._shipX = position.x;
            this._shipY = position.y;
        });
    }
}
