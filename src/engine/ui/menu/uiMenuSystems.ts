import type {System, SystemCtor} from "../../core/system";
import {UiMenuBarSystem} from "./uiMenuBarSystem";
import {UiMenuLookSystem} from "./uiMenuLookSystem";
import {UiMenuSystem} from "./uiMenuSystem";
import {UiPopupChainSystem} from "../popup/uiPopupChain";
import {UiPopupSidePlacementSystem} from "../popup/uiPopupSidePlacementSystem";

export const UI_MENU_SYSTEMS: readonly SystemCtor<System>[] = [UiPopupChainSystem, UiPopupSidePlacementSystem, UiMenuSystem, UiMenuBarSystem, UiMenuLookSystem];
