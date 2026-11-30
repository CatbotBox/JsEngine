import {TweenSpriteTint, TweenSpriteTintSystem} from "@jsengine/engine/animation";
import {NULL_ENTITY, System} from "@jsengine/engine/core";
import type {Entity} from "@jsengine/engine/core";
import {Input, resolveInputActions} from "@jsengine/engine/input";
import type {ResolvedInputActions} from "@jsengine/engine/input";
import {PresentationStats} from "@jsengine/engine/rendering";
import {AverageStat, RateWindow, WindowedCount} from "@jsengine/engine/datatypes";
import {Sprite} from "@jsengine/engine/rendering/2d";
import {formatHudText, UiText} from "@jsengine/engine/ui";
import {Demo2dHud} from "./components";
import {Demo2dConfig} from "./config";
import {commandBufferOf, INCLUDING_DISABLED} from "./worldAccess";

const MS_PER_SECOND = 1000;
const BYTES_PER_KB = 1024;
const NO_FPS_SAMPLES = 0;
const HUD_PRIORITY = 10;
const LINE_SEPARATOR = "\n";

const Demo2dHudAction = {
    ToggleHud: "toggleHud",
} as const;

export class Demo2dHudSystem extends System {
    private _hud = this.createEntityQuery([Demo2dHud]);
    private _fading = this.createEntityQuery([TweenSpriteTint, Sprite]);
    private readonly _fps = new AverageStat(NO_FPS_SAMPLES);
    private _presentationWindow!: RateWindow;
    private readonly _submits = new WindowedCount();
    private readonly _uploadedBytes = new WindowedCount();
    private _visible = true;
    private _actions!: ResolvedInputActions<typeof Demo2dHudAction>;

    override priority(): number {
        return HUD_PRIORITY;
    }

    protected onCreate(): void {
        this.requireResourceForUpdate(Demo2dConfig);
        this._actions = resolveInputActions(this.world, Demo2dHudAction);
        this._presentationWindow = new RateWindow(this.world.time.elapsedTimeMs);
    }

    onUpdate(): void {
        const hud = this._hud.tryGetSingleton({hud: Demo2dHud}, INCLUDING_DISABLED)?.hud;
        if (this.world.resources.get(Input).actionPressed(this._actions.ToggleHud)) {
            this._visible = !this._visible;
            if (hud !== undefined && hud.hud !== NULL_ENTITY) commandBufferOf(this.world).setEnabledState(hud.hud, this._visible);
        }
        if (!this._visible) return;
        const config = this.world.resources.get(Demo2dConfig).hud;
        this._fps.resetIfWindowSizeChanged(config.fpsAverageFrames);
        const frameDeltaMs = this.world.time.frameDeltaTimeMs;
        if (frameDeltaMs > 0) this._fps.add(MS_PER_SECOND / frameDeltaMs);
        this.showText(hud?.fpsCounter ?? NULL_ENTITY, formatHudText(config.fpsFormat, {fps: this._fps.getAvg().toFixed(config.fpsDecimals)}));
        const lines = [this.world.tryGetSystem(TweenSpriteTintSystem) === undefined
            ? config.fadeSystemInactiveText
            : formatHudText(config.fadingPixelsFormat, {fading: this._fading.enabledEntityCount()})];
        const presentation = this.world.resources.tryGet(PresentationStats);
        if (presentation !== undefined) {
            this.measurePresentation(presentation, config.presentationWindowMs);
            lines.push(formatHudText(config.presentationFormat, {
                submits: this._submits.perSecond.toFixed(config.presentationDecimals),
                upload: (this._uploadedBytes.deltaPer(this._submits) / BYTES_PER_KB).toFixed(config.presentationDecimals),
            }));
        }
        this.showText(hud?.entityCounter ?? NULL_ENTITY, lines.join(LINE_SEPARATOR));
    }

    private showText(entity: Entity, text: string): void {
        const label = this.world.entityManager.getComponent<UiText>(entity, UiText);
        if (label !== undefined && label.text !== text) label.text = text;
    }

    private measurePresentation(stats: PresentationStats, windowMs: number): void {
        if (!this._presentationWindow.tryClose(this.world.time.elapsedTimeMs, windowMs)) return;
        const lengthMs = this._presentationWindow.lengthMs;
        this._submits.closeWindow(stats.submittedFrames, lengthMs);
        this._uploadedBytes.closeWindow(stats.uploadedBytes, lengthMs);
    }
}
