import {System} from "../../core";
import type {SystemCtor, World} from "../../core";
import {errorText} from "../../debugging/errorText";
import {RenderingSystemGroup} from "../../rendering/renderingSystemGroup";
import {UI_GLYPH_SOURCES, UiDisplaySettings} from "../node/uiDisplaySettings";
import {loadFontFiles} from "./fontFiles";
import type {FontFaceFile, FontFaceScope} from "./fontFiles";
import type {UiFontFace} from "./uiFonts";
import {UiFonts} from "./uiFonts";
import {DEFAULT_UI_FONT_FAMILY, UiFontTextSettings} from "./uiFontTextSettings";
import {UiFontTextSystem} from "./uiFontTextSystem";

const CODE_FALLBACK_FAMILY = "monospace";
const UNQUOTED_FAMILY = /^-?[a-z_][\w-]*$/i;

function quotedFamily(family: string): string {
    return UNQUOTED_FAMILY.test(family) ? family : JSON.stringify(family);
}

function familiesOf({family, fallbackFamilies}: Readonly<UiFontFace>, lastFallback: string): string {
    return [...[family, ...fallbackFamilies].filter(name => name.length > 0).map(quotedFamily), lastFallback].join(", ");
}

function filesOf(faceOrNone: Readonly<UiFontFace> | undefined): FontFaceFile[] {
    if (faceOrNone === undefined) return [];
    return faceOrNone.files.flatMap(({file, weight, style}) => file === undefined ? [] : [{family: faceOrNone.family, path: file.sourcePath, weight, style}]);
}

export function installUiFonts(world: World, scope?: FontFaceScope): void {
    world.ensureSystemExists(UiFontsSystem);
    const system = world.tryGetSystem(UiFontsSystem);
    if (system !== undefined) system.scope = scope;
}

type UiFontFaces = Readonly<Pick<UiFonts, "sizeRows"> & Partial<Pick<UiFonts, "text" | "heading" | "code">>>;

export class UiFontsSystem extends System {
    public scope: FontFaceScope | undefined;
    private _text: UiFontFace | undefined;
    private _heading: UiFontFace | undefined;
    private _code: UiFontFace | undefined;
    private _sizeRows: number | undefined;

    override systemGroup() {
        return RenderingSystemGroup;
    }

    override updateBefore(): readonly SystemCtor<System>[] {
        return [UiFontTextSystem];
    }

    protected onCreate() {
        this.world.ensureSystemExists(UiFontTextSystem);
    }

    onUpdate() {
        const fonts = this.world.resources.tryGet(UiFonts);
        if (fonts === undefined) return;
        const {text, heading, code, sizeRows} = fonts;
        if (text === this._text && heading === this._heading && code === this._code && sizeRows === this._sizeRows) return;
        this._text = text;
        this._heading = heading;
        this._code = code;
        this._sizeRows = sizeRows;
        const files = [text, heading, code].flatMap(filesOf);
        this.apply(files.length === 0 ? fonts : {sizeRows});
        if (files.length > 0) void this.applyLoaded(files, {text, heading, code, sizeRows});
    }

    private async applyLoaded(files: readonly FontFaceFile[], faces: UiFontFaces): Promise<void> {
        try {
            await loadFontFiles(this.world, files, this.scope);
        } catch (error) {
            console.error(`The UI keeps its fallback fonts: ${errorText(error)}`);
        }
        if (faces.text === this._text && faces.heading === this._heading && faces.code === this._code) this.apply(faces);
    }

    private apply({text, heading, code, sizeRows}: UiFontFaces): void {
        const resources = this.world.resources, settings = resources.getOrCreate(UiFontTextSettings);
        settings.family = text === undefined ? DEFAULT_UI_FONT_FAMILY : familiesOf(text, DEFAULT_UI_FONT_FAMILY);
        settings.headingFamily = heading === undefined ? undefined : familiesOf(heading, DEFAULT_UI_FONT_FAMILY);
        settings.codeFamily = code === undefined ? undefined : familiesOf(code, CODE_FALLBACK_FAMILY);
        settings.sizeRows = sizeRows;
        if (code !== undefined) resources.getOrCreate(UiDisplaySettings).glyphSource = UI_GLYPH_SOURCES.host;
    }
}
