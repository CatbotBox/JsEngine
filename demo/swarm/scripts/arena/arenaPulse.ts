import {NetworkRoles, Resource, System} from "@jsengine/engine/core";
import type {SystemCtor, World} from "@jsengine/engine/core";
import {AfterPhysicsSystemGroup} from "@jsengine/engine/physics";
import {DEFAULT_TEXT_FOREGROUND_RGB, resolveTextColorRgb, TextColor} from "@jsengine/engine/rendering";
import {lerpPackedRgb} from "@jsengine/engine/animation";
import {FULL_TURN_RAD, HALF} from "@jsengine/engine/math";
import {UI_BORDER_STYLES, UiBox} from "@jsengine/engine/ui";
import type {UiBorderStyle} from "@jsengine/engine/ui";
import {SwarmArenaFrame} from "../components";
import {SwarmConfig, SwarmPhase, SwarmState} from "../../generated/config";
import type {ArenaBorderConfig} from "../../generated/config";
import {onLastLife} from "../ui/hud/hud";
import {BossIntroSystem} from "../bosses/bossIntro";

const NO_TIME_LEFT_MS = 0;
const NO_INTENSITY = 0;
const FULL_INTENSITY = 1;
const BLINK_PHASES = 2;
const NO_SHADES = 0;
const FRAME_ROW = {frame: SwarmArenaFrame};

export class ArenaPulses extends Resource {
    public waveFlashRemainingMs = NO_TIME_LEFT_MS;
    public bossFlashRemainingMs = NO_TIME_LEFT_MS;
}

export function flashArenaForBoss(world: World): void {
    world.resources.getOrCreate(ArenaPulses).bossFlashRemainingMs = world.resources.get(SwarmConfig).hud.arenaBorder.bossFlashMs;
}

interface BorderPulse {
    readonly rgb: number;
    readonly intensity: number;
}

const RESTING: BorderPulse = {rgb: DEFAULT_TEXT_FOREGROUND_RGB, intensity: NO_INTENSITY};

export class ArenaPulseSystem extends System {
    private _frames = this.createEntityQuery([SwarmArenaFrame]);
    private _shownIntermissionMs = NO_TIME_LEFT_MS;
    private _lastLifeMs = 0;
    private _bossBlinkMs = 0;
    private _restingStyle: UiBorderStyle | undefined;

    override networkRoles(): NetworkRoles {
        return NetworkRoles.Client;
    }

    protected override systemGroup() {
        return AfterPhysicsSystemGroup;
    }

    override updateAfter(): readonly SystemCtor<System>[] {
        return [BossIntroSystem];
    }

    protected onCreate(): void {
        this.requireResourceForUpdate(SwarmState);
        this.requireResourceForUpdate(SwarmConfig);
        this.requireAnyForUpdate(this._frames);
    }

    onUpdate(): void {
        const state = this.world.resources.get(SwarmState), config = this.world.resources.get(SwarmConfig).hud.arenaBorder;
        const pulses = this.world.resources.getOrCreate(ArenaPulses), elapsedMs = this.world.time.deltaTimeMs;
        if (state.phase === SwarmPhase.Playing && this._shownIntermissionMs > NO_TIME_LEFT_MS && state.intermissionRemainingMs <= NO_TIME_LEFT_MS) {
            pulses.waveFlashRemainingMs = config.waveFlashMs;
        }
        this._shownIntermissionMs = state.intermissionRemainingMs;
        pulses.waveFlashRemainingMs = Math.max(NO_TIME_LEFT_MS, pulses.waveFlashRemainingMs - elapsedMs);
        pulses.bossFlashRemainingMs = Math.max(NO_TIME_LEFT_MS, pulses.bossFlashRemainingMs - elapsedMs);
        this._bossBlinkMs = pulses.bossFlashRemainingMs > NO_TIME_LEFT_MS ? this._bossBlinkMs + elapsedMs : 0;
        this._lastLifeMs = onLastLife(state) ? this._lastLifeMs + elapsedMs : 0;
        this.paint(config, this.pulseOf(state, config, pulses));
    }

    private pulseOf(state: SwarmState, config: ArenaBorderConfig, pulses: ArenaPulses): BorderPulse {
        if (pulses.bossFlashRemainingMs > NO_TIME_LEFT_MS) {
            const blinkMs = this.world.resources.get(SwarmConfig).hud.bossIntro.flashIntervalMs;
            const lit = blinkMs <= 0 || Math.floor(this._bossBlinkMs / blinkMs) % BLINK_PHASES === 0;
            return {rgb: config.bossColor, intensity: lit ? FULL_INTENSITY : HALF};
        }
        if (pulses.waveFlashRemainingMs > NO_TIME_LEFT_MS && config.waveFlashMs > 0) {
            return {rgb: config.waveColor, intensity: pulses.waveFlashRemainingMs / config.waveFlashMs};
        }
        if (onLastLife(state) && config.lastLifePulseMs > 0) {
            return {rgb: config.lastLifeColor, intensity: HALF - HALF * Math.cos(FULL_TURN_RAD * this._lastLifeMs / config.lastLifePulseMs)};
        }
        return RESTING;
    }

    private paint(config: ArenaBorderConfig, pulse: BorderPulse): void {
        const frame = this._frames.tryGetSingleton(FRAME_ROW)?.frame;
        const box = frame === undefined ? undefined : this.world.entityManager.getComponent<UiBox>(frame.border, UiBox);
        if (box === undefined) return;
        const shades = Math.max(NO_SHADES, config.shades);
        const shade = shades === NO_SHADES ? NO_INTENSITY : Math.round(Math.min(FULL_INTENSITY, pulse.intensity) * shades) / shades;
        const resting = shade <= NO_INTENSITY;
        if (this._restingStyle === undefined) this._restingStyle = box.border;
        const color = resting ? config.color : TextColor.packedRgb(lerpPackedRgb(resolveTextColorRgb(config.color, DEFAULT_TEXT_FOREGROUND_RGB), pulse.rgb, shade));
        const style = resting ? this._restingStyle : UI_BORDER_STYLES.thick;
        if (box.borderColor !== color) box.borderColor = color;
        if (box.border !== style) box.border = style;
    }
}
