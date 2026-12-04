import {System, Unchanged} from "@jsengine/engine/core";
import type {SystemCtor, World} from "@jsengine/engine/core";
import {RenderingSystemGroup} from "@jsengine/engine/rendering";
import {TranslationSystemGroup} from "@jsengine/engine/translation";
import {TextColor} from "@jsengine/engine/rendering";
import {DEFAULT_UI_SCALE, UI_GLYPH_SOURCES, UiBox, UiButton, UiDisplaySettings, UiDropdown, UiScaleSnapping, UiText, UiTextField} from "@jsengine/engine/ui";
import {installUiBoxPaint} from "@jsengine/engine/ui/boxPaint";
import {installUiCheckboxes} from "@jsengine/engine/ui/checkbox";
import {installUiFontText, UiFontTextSettings} from "@jsengine/engine/ui/font";
import {editorAppLookOf} from "./editorAppLook";
import {WINDOW_UI_FONT} from "./editorCssFont";
import type {EditorAppButtonColors, EditorAppLook, EditorAppTextFieldLook} from "./editorAppLook";
import {EditorAppLookRole} from "./lookComponents";
import {lookRoleColor} from "./lookRoles";
import {WINDOW_BOX_PAINT_RULES} from "./windowBoxPaints";
import {windowUiThemes} from "./windowFieldThemes";

const INCLUDE_DISABLED = true;
const TEXT_FIELD_COLOR_KEYS: readonly (keyof EditorAppTextFieldLook)[] = ["foreground", "placeholderColor", "selectionBackground", "caretColor"];
const BOX_ROLES = {read: {role: EditorAppLookRole}, write: {box: UiBox}};
const BUTTON_ROLES = {read: {role: EditorAppLookRole}, write: {button: UiButton}};
const TEXT_ROLES = {read: {role: EditorAppLookRole}, write: {text: UiText}};
const TEXT_FIELDS = {write: {field: UiTextField}};
const DROPDOWN_BUTTONS = {read: {dropdown: UiDropdown}, write: {button: UiButton}};
const DROPDOWN_COLOR_KEYS: readonly (keyof EditorAppButtonColors)[] = ["background", "hoveredBackground", "pressedBackground", "focusedBackground", "borderColor", "hoveredBorderColor"];
const ADDED = {includeDisabled: INCLUDE_DISABLED, structuralFilter: "additions" as const};
const NO_SCALE = 0;

export function snappedUnitFontSizeRows(world: World): number {
    const requested = world.resources.tryGet(UiDisplaySettings)?.scale ?? DEFAULT_UI_SCALE;
    const effective = world.resources.tryGet(UiScaleSnapping)?.effectiveScale(requested) ?? requested;
    return effective > NO_SCALE ? WINDOW_UI_FONT.sizeRows * requested / effective : WINDOW_UI_FONT.sizeRows;
}

export function installWindowLook(world: World): void {
    for (const theme of windowUiThemes()) world.resources.insert(theme);
    world.resources.getOrCreate(UiDisplaySettings).glyphSource = UI_GLYPH_SOURCES.host;
    installUiFontText(world, WINDOW_UI_FONT);
    installUiBoxPaint(world, WINDOW_BOX_PAINT_RULES);
    installUiCheckboxes(world);
}

export class EditorAppLookSystem extends System {
    private readonly _boxes = this.createEntityQuery([EditorAppLookRole, UiBox]);
    private readonly _buttons = this.createEntityQuery([EditorAppLookRole, UiButton]);
    private readonly _texts = this.createEntityQuery([EditorAppLookRole, UiText]);
    private readonly _textFields = this.createEntityQuery([UiTextField]);
    private readonly _dropdowns = this.createEntityQuery([UiDropdown, UiButton]);
    private readonly _engineTextField = new UiTextField();
    private _installed = false;

    override updateAfter(): readonly SystemCtor<System>[] {
        return [TranslationSystemGroup];
    }

    override updateBefore(): readonly SystemCtor<System>[] {
        return [RenderingSystemGroup];
    }

    onUpdate(): void {
        const look = editorAppLookOf(this.world);
        if (!this._installed) {
            this._installed = true;
            if (look.kind === "window") installWindowLook(this.world);
        }
        if (look.kind === "window") this.fitFontToSnappedUnit();
        this.paintRoles(look);
        if (look.textFieldOrNone !== undefined) this.paintTextFields(look.textFieldOrNone);
        if (look.dropdownButtonOrNone !== undefined) this.paintDropdowns(look.dropdownButtonOrNone);
    }

    private paintDropdowns(colors: EditorAppButtonColors): void {
        this._dropdowns.stream(DROPDOWN_BUTTONS, {...ADDED, filterLastUpdated: this.lastUpdateStamp, filterBlackList: [UiButton]}).consume(({button}) => {
            let changed = false;
            for (const key of DROPDOWN_COLOR_KEYS) {
                if (!TextColor.isDefault(button[key])) continue;
                button[key] = colors[key];
                changed = true;
            }
            return changed ? undefined : Unchanged;
        });
    }

    private fitFontToSnappedUnit(): void {
        const settings = this.world.resources.tryGet(UiFontTextSettings), sizeRows = snappedUnitFontSizeRows(this.world);
        if (settings !== undefined && settings.sizeRows !== sizeRows) settings.sizeRows = sizeRows;
    }

    private paintRoles(look: EditorAppLook): void {
        const stamp = this.lastUpdateStamp;
        this._boxes.stream(BOX_ROLES, {...ADDED, filterLastUpdated: stamp, filterBlackList: [UiBox]}).consume(({role, box}) => {
            const color = lookRoleColor(look, role.role, "box");
            if (color === undefined || box.background === color) return Unchanged;
            box.background = color;
            return undefined;
        });
        this._buttons.stream(BUTTON_ROLES, {...ADDED, filterLastUpdated: stamp, filterBlackList: [UiButton]}).consume(({role, button}) => {
            const color = lookRoleColor(look, role.role, "button");
            if (color === undefined || button.background === color) return Unchanged;
            button.background = color;
            return undefined;
        });
        this._texts.stream(TEXT_ROLES, {...ADDED, filterLastUpdated: stamp, filterBlackList: [UiText]}).consume(({role, text}) => {
            const color = lookRoleColor(look, role.role, "text");
            if (color === undefined || text.foreground === color) return Unchanged;
            text.foreground = color;
            return undefined;
        });
    }

    private paintTextFields(fieldLook: EditorAppTextFieldLook): void {
        const engineDefaults = this._engineTextField;
        this._textFields.stream(TEXT_FIELDS, {...ADDED, filterLastUpdated: this.lastUpdateStamp}).consume(({field}) => {
            let changed = false;
            for (const key of TEXT_FIELD_COLOR_KEYS) {
                if (field[key] !== engineDefaults[key] || field[key] === fieldLook[key]) continue;
                field[key] = fieldLook[key];
                changed = true;
            }
            return changed ? undefined : Unchanged;
        });
    }
}
