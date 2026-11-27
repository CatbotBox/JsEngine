import {System} from "@jsengine/engine/core";
import type {Entity} from "@jsengine/engine/core";
import {UI_GLYPH_SOURCES, UiRoot, UiTextRenderSettings} from "@jsengine/engine/ui";
import type {UiGlyphSourceKind} from "@jsengine/engine/ui";
import {SwarmConfig} from "./config";
import {UI_DISPLAY_PRIORITY} from "./frameOrder";

export class SwarmUiDisplaySystem extends System {
    private readonly _roots = this.createEntityQuery([UiRoot]);
    private readonly _textRenderSettings = this.createEntityQuery([UiTextRenderSettings]);
    private readonly _rescaledRoots: Entity[] = [];

    override priority(): number {
        return UI_DISPLAY_PRIORITY;
    }

    protected onCreate(): void {
        this.requireResourceForUpdate(SwarmConfig);
    }

    onUpdate(): void {
        const config = this.world.resources.get(SwarmConfig);
        this.applyUiScale(config.uiScale);
        this.applyGlyphSource(config.smoothText ? UI_GLYPH_SOURCES.host : UI_GLYPH_SOURCES.pixelFont);
    }

    private applyUiScale(scale: number): void {
        const rescaled = this._rescaledRoots;
        rescaled.length = 0;
        this._roots.stream({read: {root: UiRoot}}, {includeEntity: true}).consume(({entity, root}) => {
            if (root.scale !== scale) rescaled.push(entity);
        });
        const entityManager = this.world.entityManager;
        for (const entity of rescaled) entityManager.getComponent<UiRoot>(entity, UiRoot)!.scale = scale;
    }

    private applyGlyphSource(glyphSource: UiGlyphSourceKind): void {
        const row = this._textRenderSettings.tryGetSingleton({settings: UiTextRenderSettings}, {includeEntity: true});
        if (row === undefined || row.settings.glyphSource === glyphSource) return;
        this.world.entityManager.getComponent<UiTextRenderSettings>(row.entity, UiTextRenderSettings)!.glyphSource = glyphSource;
    }
}
