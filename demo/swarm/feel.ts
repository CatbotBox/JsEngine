import {Resource, System} from "@jsengine/engine/core";
import type {Entity, World} from "@jsengine/engine/core";
import {Camera, CellsRenderBackend, TextSprite, WHITE_RGB} from "@jsengine/engine/rendering";
import type {TextColor} from "@jsengine/engine/rendering";
import {Sprite, SpriteImage} from "@jsengine/engine/rendering/2d";
import {formatHudText} from "@jsengine/engine/rendering/text";
import type {HudValues} from "@jsengine/engine/rendering/text";
import {LocalPosition} from "@jsengine/engine/translation";
import {PrefabSpawner} from "@jsengine/engine/scene";
import {DeathPop, RecycledAnimation, ScorePopup} from "./components";
import type {Enemy} from "./components";
import {ENEMY_DEATH_PRIORITY, FEEL_PRIORITY, POPUP_PRIORITY} from "./frameOrder";
import {SwarmPhase, SwarmState} from "./resources";
import {commandBufferOf, requirePrefab, simulationStepMs, WIDTH_UNITS_PER_SCREEN_UNIT_Y} from "./simulation";
import {SwarmConfig, UNSCALED} from "./config";
import type {ComboConfig, ShakeKick} from "./config";

const FIRST_MULTIPLIER = 1;
const RGBA_BYTES = 4;
const ALPHA_OFFSET = 3;
const TRANSPARENT_ALPHA = 0;
const FULL_CHANNEL = 255;
const GOLDEN_ANGLE_RAD = Math.PI * (3 - Math.sqrt(5));
const NO_SHAKE = 0;
const FIRST_SLOT = 0;

export const KillCause = {
    Shot: "shot",
    Bomb: "bomb",
} as const;

export type KillCause = typeof KillCause[keyof typeof KillCause];

interface PendingPopup {
    readonly x: number;
    readonly y: number;
    readonly text: string;
    readonly color: TextColor;
}

export class KillEffects extends Resource {
    public readonly popups: PendingPopup[] = [];
    public readonly deathPopX: number[] = [];
    public readonly deathPopY: number[] = [];
    public nextDeathPopSlot = FIRST_SLOT;

    public queuePopup(x: number, y: number, text: string, color: TextColor): void {
        this.popups.push({x, y, text, color});
    }

    public queueDeathPop(x: number, y: number, poolSize: number): void {
        if (this.deathPopX.length >= poolSize) return;
        this.deathPopX.push(x);
        this.deathPopY.push(y);
    }
}

const flashImages = new WeakMap<SpriteImage, SpriteImage>();
const restImages = new WeakMap<SpriteImage, SpriteImage>();

function whiteSilhouetteOf(image: SpriteImage): SpriteImage {
    const cached = flashImages.get(image);
    if (cached !== undefined) return cached;
    const rgba = image.rgba.slice();
    for (let i = 0; i < rgba.length; i += RGBA_BYTES) {
        if (rgba[i + ALPHA_OFFSET] === TRANSPARENT_ALPHA) continue;
        rgba[i] = FULL_CHANNEL;
        rgba[i + 1] = FULL_CHANNEL;
        rgba[i + 2] = FULL_CHANNEL;
    }
    const silhouette = SpriteImage.fromPixels(image.sizeX, image.sizeY, rgba);
    flashImages.set(image, silhouette);
    restImages.set(silhouette, image);
    return silhouette;
}

export function isHitFlashImage(image: SpriteImage | undefined): boolean {
    return image !== undefined && restImages.has(image);
}

export function flashEnemy(enemy: Enemy, sprite: Sprite, flashMs: number): void {
    if (enemy.hitFlashRemainingMs <= 0 && sprite.image !== undefined) sprite.image = whiteSilhouetteOf(sprite.image);
    sprite.tint = WHITE_RGB;
    enemy.hitFlashRemainingMs = flashMs;
}

export function fadeHitFlash(enemy: Enemy, sprite: Sprite, stepMs: number): void {
    enemy.hitFlashRemainingMs -= stepMs;
    if (enemy.hitFlashRemainingMs > 0) return;
    enemy.hitFlashRemainingMs = 0;
    const image = sprite.image;
    if (image !== undefined) sprite.image = restImages.get(image) ?? image;
    sprite.tint = enemy.woundedTint;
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
    state.combo = 0;
    state.comboRemainingMs = 0;
}

function queuePopupText(effects: KillEffects, x: number, y: number, format: string, values: HudValues, color: TextColor): void {
    effects.queuePopup(x, y, formatHudText(format, values), color);
}

export function queueDeathPopUnlessPopping(world: World, entity: Entity, x: number, yWidthUnits: number): void {
    if (world.entityManager.hasComponent(entity, DeathPop)) return;
    world.resources.getOrCreate(KillEffects).queueDeathPop(x, yWidthUnits / WIDTH_UNITS_PER_SCREEN_UNIT_Y, world.resources.get(SwarmConfig).feel.deathPops.size);
}

export function scoreKill(world: World, state: SwarmState, enemy: Enemy, x: number, yWidthUnits: number, cause: KillCause): number {
    const feel = world.resources.get(SwarmConfig).feel;
    const effects = world.resources.getOrCreate(KillEffects);
    const multiplierBefore = comboMultiplierOf(state.combo, feel.combo);
    state.combo++;
    state.comboRemainingMs = feel.combo.windowMs;
    if (state.combo > state.bestCombo) state.bestCombo = state.combo;
    const multiplier = comboMultiplierOf(state.combo, feel.combo);
    const points = enemy.points * multiplier;
    state.score += points;
    state.kills++;
    const popups = feel.popups;
    if (multiplier > multiplierBefore) {
        queuePopupText(effects, state.shipX, state.shipY + popups.comboOffsetYUnits, popups.comboFormat, {multiplier, combo: state.combo}, popups.comboColor);
    }
    if (cause === KillCause.Shot && enemy.points >= popups.minKillPoints) {
        queuePopupText(effects, x, yWidthUnits / WIDTH_UNITS_PER_SCREEN_UNIT_Y, popups.killFormat, {points, multiplier}, popups.killColor);
    }
    if (enemy.armour > 0 || enemy.radiusUnits >= feel.hitStop.bossMinRadiusUnits) startHitStop(state, feel.hitStop.bigKillMs);
    return points;
}

export function queueBombPopup(world: World, state: SwarmState, points: number, kills: number): void {
    if (kills <= 0) return;
    const popups = world.resources.get(SwarmConfig).feel.popups;
    queuePopupText(world.resources.getOrCreate(KillEffects), state.shipX, state.shipY + popups.bombOffsetYUnits, popups.bombFormat, {points, kills}, popups.bombColor);
}

export class GameFeelSystem extends System {
    private _camera = this.createEntityQuery([Camera, LocalPosition]);
    private _shakeSteps = 0;
    private _shownOffsetX = NO_SHAKE;
    private _shownOffsetY = NO_SHAKE;

    override priority(): number {
        return FEEL_PRIORITY;
    }

    protected onCreate(): void {
        this.requireResourceForUpdate(SwarmState);
        this.requireResourceForUpdate(SwarmConfig);
        this.world.resources.getOrCreate(KillEffects);
    }

    onUpdate(): void {
        const state = this.world.resources.get(SwarmState);
        const feel = this.world.resources.get(SwarmConfig).feel;
        const realMs = this.world.time.deltaTimeMs;
        state.simulationTimeScale = state.hitStopRemainingMs > 0 ? feel.hitStop.timeScale : UNSCALED;
        state.hitStopRemainingMs = Math.max(0, state.hitStopRemainingMs - realMs);
        if (state.phase === SwarmPhase.Playing) {
            state.runTimeMs += realMs;
            this.advanceCombo(state, simulationStepMs(this.world));
        }
        this.shakeCamera(state, realMs);
    }

    private advanceCombo(state: SwarmState, stepMs: number): void {
        if (state.combo === 0) return;
        state.comboRemainingMs -= stepMs;
        if (state.comboRemainingMs <= 0) breakCombo(state);
    }

    private shakeCamera(state: SwarmState, realMs: number): void {
        state.shakeRemainingMs = Math.max(0, state.shakeRemainingMs - realMs);
        const amplitude = shakeAmplitudeNow(state);
        this._shakeSteps = amplitude > NO_SHAKE ? this._shakeSteps + 1 : 0;
        const angle = this._shakeSteps * GOLDEN_ANGLE_RAD;
        let x = amplitude * Math.cos(angle), y = amplitude * Math.sin(angle) / WIDTH_UNITS_PER_SCREEN_UNIT_Y;
        if (this.world.resources.tryGet(CellsRenderBackend) !== undefined) {
            x = Math.round(x);
            y = Math.round(y);
        }
        state.shakeOffsetX = x;
        state.shakeOffsetY = y;
        if (x === this._shownOffsetX && y === this._shownOffsetY) return;
        this._shownOffsetX = x;
        this._shownOffsetY = y;
        this._camera.stream({write: {position: LocalPosition}}).consume(({position}) => {
            position.x = x;
            position.y = y;
        });
    }
}

export class ScorePopupSystem extends System {
    private _popups = this.createEntityQuery([ScorePopup]);

    override priority(): number {
        return POPUP_PRIORITY;
    }

    protected onCreate(): void {
        this.requireResourceForUpdate(SwarmConfig);
        this.world.resources.getOrCreate(KillEffects);
    }

    onUpdate(): void {
        const pending = this.world.resources.get(KillEffects).popups;
        if (pending.length === 0) return;
        const config = this.world.resources.get(SwarmConfig).feel.popups;
        const prefab = requirePrefab(config.prefab, "feel.popups.prefab");
        const spawner = this.world.resources.get(PrefabSpawner), buffer = commandBufferOf(this.world);
        let live = this._popups.enabledEntityCount();
        for (const popup of pending) {
            if (live >= config.maxLive) break;
            const spawned = spawner.spawn(buffer, prefab);
            const text = spawned.rootComponent(TextSprite);
            text.image = [popup.text];
            text.foreground = popup.color;
            const position = spawned.rootComponent(LocalPosition);
            position.x = popup.x;
            position.y = popup.y;
            live++;
        }
        pending.length = 0;
    }
}

export class DeathPopPoolSystem extends System {
    private _pool = this.createEntityQuery([RecycledAnimation, Sprite, LocalPosition]);
    private _poolRequested = false;

    override priority(): number {
        return ENEMY_DEATH_PRIORITY;
    }

    protected onCreate(): void {
        this.requireResourceForUpdate(SwarmState);
        this.requireResourceForUpdate(SwarmConfig);
        this.world.resources.getOrCreate(KillEffects);
    }

    onUpdate(): void {
        const effects = this.world.resources.get(KillEffects);
        const poolSize = this._pool.enabledEntityCount();
        if (poolSize === 0) {
            this.requestPool();
            effects.deathPopX.length = 0;
            effects.deathPopY.length = 0;
            return;
        }
        this._poolRequested = false;
        const pending = effects.deathPopX.length, firstSlot = effects.nextDeathPopSlot % poolSize;
        const xs = effects.deathPopX, ys = effects.deathPopY;
        const stepMs = simulationStepMs(this.world);
        let slot = FIRST_SLOT;
        this._pool.stream({write: {animation: RecycledAnimation, sprite: Sprite, position: LocalPosition}}).consume(({animation, sprite, position}) => {
            const queued = (slot - firstSlot + poolSize) % poolSize;
            slot++;
            if (queued < pending) {
                position.x = xs[queued];
                position.y = ys[queued];
                animation.elapsedMs = 0;
            } else {
                animation.elapsedMs += stepMs;
            }
            const frame = Math.floor(animation.elapsedMs / animation.frameDurationMs);
            const image = frame < animation.frames.length ? animation.frames[frame] : undefined;
            if (sprite.image !== image) sprite.image = image;
        });
        effects.nextDeathPopSlot = (firstSlot + pending) % poolSize;
        xs.length = 0;
        ys.length = 0;
    }

    private requestPool(): void {
        const state = this.world.resources.get(SwarmState);
        if (this._poolRequested || state.phase !== SwarmPhase.Playing) return;
        const pool = this.world.resources.get(SwarmConfig).feel.deathPops;
        const prefab = requirePrefab(pool.prefab, "feel.deathPops.prefab");
        const spawner = this.world.resources.get(PrefabSpawner), buffer = commandBufferOf(this.world);
        for (let i = 0; i < pool.size; i++) spawner.spawn(buffer, prefab);
        this._poolRequested = true;
    }
}
