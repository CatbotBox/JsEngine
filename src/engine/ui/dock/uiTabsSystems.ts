import type {System, SystemCtor} from "../../core/system";
import {UiTabsPageSystem} from "./uiTabsPageSystem";
import {UiTabsSystem} from "./uiTabsSystem";

export const UI_TABS_SYSTEMS: readonly SystemCtor<System>[] = [UiTabsSystem, UiTabsPageSystem];
