import type {System, SystemCtor} from "../core/system";
import {UiSplitLayoutSystem} from "./uiSplitLayoutSystem";
import {UiSplitSystem} from "./uiSplitSystem";

export const UI_SPLIT_SYSTEMS: readonly SystemCtor<System>[] = [UiSplitSystem, UiSplitLayoutSystem];
