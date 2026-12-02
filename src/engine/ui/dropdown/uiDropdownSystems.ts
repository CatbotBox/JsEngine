import type {System, SystemCtor} from "../../core/system";
import {UiDropdownLookSystem} from "./uiDropdownLookSystem";
import {UiDropdownSystem} from "./uiDropdownSystem";

export const UI_DROPDOWN_SYSTEMS: readonly SystemCtor<System>[] = [UiDropdownSystem, UiDropdownLookSystem];
