import type {System, SystemCtor} from "../../core/system";
import {UiNumberFieldSystem} from "./uiNumberFieldSystem";
import {UiNumberFieldTextSystem} from "./uiNumberFieldTextSystem";

export const UI_NUMBER_FIELD_SYSTEMS: readonly SystemCtor<System>[] = [UiNumberFieldSystem, UiNumberFieldTextSystem];
