import type {System, SystemCtor} from "../../core/system";
import {UiFocusSystem} from "./uiFocusSystem";
import {UiInputSystemGroup} from "./uiInputSystemGroup";
import {UiKeyboardSystem} from "./uiKeyboardSystem";
import {UiPointerSystem} from "./uiPointerSystem";
import {UiScrollSystem} from "../node/uiScrollSystem";
import {UiTextFieldHostSystem} from "../textField/uiTextFieldHostSystem";
import {UiTextFieldSystem} from "../textField/uiTextFieldSystem";

export const UI_INPUT_SYSTEMS: readonly SystemCtor<System>[] = [
    UiInputSystemGroup,
    UiPointerSystem,
    UiScrollSystem,
    UiFocusSystem,
    UiTextFieldSystem,
    UiKeyboardSystem,
    UiTextFieldHostSystem,
];
