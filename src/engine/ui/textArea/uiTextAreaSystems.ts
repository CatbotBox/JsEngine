import type {System, SystemCtor} from "../../core/system";
import {UiTextAreaCaretSystem} from "./uiTextAreaCaretSystem";
import {UiTextAreaDrawerSystem} from "./uiTextAreaDrawerSystem";
import {UiTextAreaSystem} from "./uiTextAreaSystem";

export const UI_TEXT_AREA_SYSTEMS: readonly SystemCtor<System>[] = [UiTextAreaSystem, UiTextAreaCaretSystem, UiTextAreaDrawerSystem];
