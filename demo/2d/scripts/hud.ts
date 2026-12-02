import {TweenSpriteTint, TweenSpriteTintSystem} from "@jsengine/engine/animation";
import {commandBufferOf, INCLUDING_DISABLED, NULL_ENTITY, System} from "@jsengine/engine/core";
import type {Entity, SystemCtor} from "@jsengine/engine/core";
import {Input} from "@jsengine/engine/input";
import {PresentationStats, RenderingSystemGroup} from "@jsengine/engine/rendering";
import {FrameRate, RateWindow, WindowedCount} from "@jsengine/engine/datatypes";
import {Sprite} from "@jsengine/engine/rendering/2d";
import {formatHudText, UiText} from "@jsengine/engine/ui";
import {BYTES_PER_KB} from "@jsengine/engine/math";
import {TranslationSystemGroup} from "@jsengine/engine/translation";
import {Demo2dHud} from "./components";
import {Demo2dConfig} from "../generated/config";
import {projectInputActionsOf} from "../generated/inputActions";
import type {ProjectInputActions} from "../generated/inputActions";

const LINE_SEPARATOR = "\n";

export class Demo2dHudSystem extends System {
    private _hud = this.createEntityQuery([Demo2dHud]);
    private _fading = this.createEntityQuery([TweenSpriteTint, Sprite]);
    private readonly _fps = new FrameRate();
    private _presentationWindow!: RateWindow;
    private readonly _submits = new WindowedCount();
    private readonly _uploadedBytes = new WindowedCount();
    private _visible = true;
    private _actions!: ProjectInputActions;

    override updateAfter(): readonly SystemCtor<System>[] {
        return [TranslationSystemGroup];
    }

    override updateBefore(): readonly SystemCtor<System>[] {
        return [RenderingSystemGroup];
    }

    protected onCreate(): void {
        this.requireResourceForUpdate(Demo2dConfig);
        this._actions = projectInputActionsOf(this.world);
        this._presentationWindow = new RateWindow(this.world.time.elapsedTimeMs);
    }

    onUpdate(): void {
        const hud = this._hud.tryGetSingleton({hud: Demo2dHud}, INCLUDING_DISABLED)?.hud;
        if (this.world.resources.get(Input).actionPressed(this._actions.toggleHud)) {
            this._visible = !this._visible;
            if (hud !== undefined && hud.hud !== NULL_ENTITY) commandBufferOf(this.world).setEnabledState(hud.hud, this._visible);
        }
        if (!this._visible) return;
        const config = this.world.resources.get(Demo2dConfig).hud;
        this._fps.addFrame(this.world.time.frameDeltaTimeMs, config.fpsWindowMs);
        this.showText(hud?.fpsCounter ?? NULL_ENTITY, formatHudText(config.fpsFormat, {fps: this._fps.perSecond.toFixed(config.fpsDecimals)}));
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
