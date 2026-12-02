import type {System, SystemCtor} from "../../core/system";
import {UiListLookSystem} from "./uiListLookSystem";
import {UiListRevealSystem} from "./uiListRevealSystem";
import {UiListSystem} from "./uiListSystem";

export const UI_LIST_SYSTEMS: readonly SystemCtor<System>[] = [UiListSystem, UiListRevealSystem, UiListLookSystem];
