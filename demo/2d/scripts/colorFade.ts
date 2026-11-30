import {System} from "@jsengine/engine/core";
import {Sprite} from "@jsengine/engine/rendering/2d";
import {interpolateRgb} from "./color";
import {FadeToColor, OriginalColor} from "./components";
import {commandBufferOf} from "./worldAccess";

const COLOR_FADE_PRIORITY = 20;

export class ColorFadeSystem extends System {
    private _fading = this.createEntityQuery([OriginalColor, FadeToColor, Sprite]);

    override priority(): number {
        return COLOR_FADE_PRIORITY;
    }

    protected onCreate(): void {
        this.requireAllForUpdate(this._fading);
    }

    public fadingCount(): number {
        return this._fading.enabledEntityCount();
    }

    onUpdate(): void {
        const deltaTimeMs = this.world.time.deltaTimeMs;
        const buffer = commandBufferOf(this.world);
        this._fading.stream({
            read: {originalColor: OriginalColor},
            write: {fadeToColor: FadeToColor, sprite: Sprite},
        }, {
            includeEntity: true,
        }).consume(({entity, sprite, fadeToColor, originalColor}) => {
            fadeToColor.elapsedMs += deltaTimeMs;
            const progress = fadeToColor.elapsedMs / fadeToColor.durationMs;
            sprite.tint = interpolateRgb(originalColor.rgb, fadeToColor.targetRgb, progress);
            if (fadeToColor.elapsedMs >= fadeToColor.durationMs) {
                buffer.removeComponent(entity, FadeToColor);
                buffer.removeComponent(entity, OriginalColor);
            }
        });
    }
}
