import {System} from "@jsengine/engine/core";
import type {SystemCtor} from "@jsengine/engine/core";
import {AfterPhysicsSystemGroup} from "@jsengine/engine/physics";
import {TextColor} from "@jsengine/engine/rendering";
import {UI_LOOKS, UI_TOGGLE_LOOKS, UiButtonTheme, uiLookOf, UiToggleTheme} from "@jsengine/engine/ui";
import type {UiLook} from "@jsengine/engine/ui";
import {UiCheckboxTheme} from "@jsengine/engine/ui/checkbox";
import {MarbleUiStyle} from "../generated/resources";
import {MarbleLookPartSystem} from "./lookParts";

const BUTTON_PADDING_COLUMNS = 1;
const TERMINAL_PADDING_ROWS = 0;
const NO_BORDER = "none";

export function buttonThemeFor(style: MarbleUiStyle, look: UiLook): UiButtonTheme {
    const button = style.button, inWindow = look === UI_LOOKS.window, plainFill = inWindow ? button.fill : TextColor.DEFAULT;
    return Object.assign(new UiButtonTheme(), {
        foreground: button.text,
        disabledForeground: button.lockedText,
        background: plainFill,
        hoveredBackground: button.hoverFill,
        pressedBackground: button.pressedFill,
        focusedBackground: button.selectedFill,
        disabledBackground: plainFill,
        border: NO_BORDER,
        cornerRadius: button.cornerRadius,
        paddingX: BUTTON_PADDING_COLUMNS,
        paddingY: inWindow ? button.paddingRows : TERMINAL_PADDING_ROWS,
    });
}

export class MarbleUiThemeSystem extends System {
    private _themedLook: UiLook | undefined;

    protected override systemGroup() {
        return AfterPhysicsSystemGroup;
    }

    override updateBefore(): readonly SystemCtor<System>[] {
        return [MarbleLookPartSystem];
    }

    protected onCreate(): void {
        this.requireResourceForUpdate(MarbleUiStyle);
    }

    onUpdate(): void {
        const look = uiLookOf(this.world);
        if (look === this._themedLook) return;
        this._themedLook = look;
        const style = this.world.resources.get(MarbleUiStyle), resources = this.world.resources;
        resources.insert(buttonThemeFor(style, look));
        const toggle = {look: look === UI_LOOKS.window ? UI_TOGGLE_LOOKS.switch : UI_TOGGLE_LOOKS.checkbox, onColor: style.meter.fill, offColor: style.mutedColor};
        resources.insert(Object.assign(new UiToggleTheme(), toggle));
        if (look === UI_LOOKS.window) resources.insert(Object.assign(new UiCheckboxTheme(), {markColor: style.button.selectedText, emptyColor: style.meter.track}));
    }
}
