import type {System, SystemCtor} from "../../core/system";
import {UiFoldoutLookSystem} from "./uiFoldoutLookSystem";
import {UiFoldoutSystem} from "./uiFoldoutSystem";

export const UI_FOLDOUT_SYSTEMS: readonly SystemCtor<System>[] = [UiFoldoutSystem, UiFoldoutLookSystem];
