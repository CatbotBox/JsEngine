import type {System, SystemCtor} from "../../core/system";
import {UiTextAreaCaretSystem} from "./uiTextAreaCaretSystem";
import {UiTextAreaSystem} from "./uiTextAreaSystem";

export const UI_TEXT_AREA_SYSTEMS: readonly SystemCtor<System>[] = [UiTextAreaSystem, UiTextAreaCaretSystem];
