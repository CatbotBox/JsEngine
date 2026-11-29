import type {System, SystemCtor} from "../core/system";
import {UiListLookSystem} from "./uiListLookSystem";
import {UiListSystem} from "./uiListSystem";

export const UI_LIST_SYSTEMS: readonly SystemCtor<System>[] = [UiListSystem, UiListLookSystem];
