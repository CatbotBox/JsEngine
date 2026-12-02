import type {System, SystemCtor} from "../../core/system";
import {UiPopupChainSystem} from "./uiPopupChain";
import {UiPopupSidePlacementSystem} from "./uiPopupSidePlacementSystem";

export const UI_POPUP_MENU_SYSTEMS: readonly SystemCtor<System>[] = [UiPopupChainSystem, UiPopupSidePlacementSystem];
