import type {System, SystemCtor} from "../../core/system";
import {UiTreeRenameSystem} from "./uiTreeRenameSystem";
import {UiTreeRowSystem} from "./uiTreeRowSystem";
import {UiTreeViewSystem} from "./uiTreeViewSystem";

export const UI_TREE_VIEW_SYSTEMS: readonly SystemCtor<System>[] = [UiTreeViewSystem, UiTreeRenameSystem, UiTreeRowSystem];
