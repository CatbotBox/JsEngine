import type {System, SystemCtor} from "../core/system";
import {UiFocusSystem} from "./uiFocusSystem";
import {UiInputSystemGroup} from "./uiInputSystemGroup";
import {UiKeyboardSystem} from "./uiKeyboardSystem";
import {UiPointerSystem} from "./uiPointerSystem";
import {UiScrollSystem} from "./uiScrollSystem";
import {UiTextFieldHostSystem} from "./uiTextFieldHostSystem";
import {UiTextFieldSystem} from "./uiTextFieldSystem";

export const UI_INPUT_SYSTEMS: readonly SystemCtor<System>[] = [
    UiInputSystemGroup,
    UiPointerSystem,
    UiScrollSystem,
    UiFocusSystem,
    UiTextFieldSystem,
    UiKeyboardSystem,
    UiTextFieldHostSystem,
];
