import type {System, SystemCtor} from "../../core/system";
import {UiPopupDismissSystem} from "./uiPopupDismissSystem";
import {UiPopupPlacementSystem} from "./uiPopupPlacementSystem";

export const UI_POPUP_SYSTEMS: readonly SystemCtor<System>[] = [UiPopupDismissSystem, UiPopupPlacementSystem];
