import {Component, NULL_ENTITY} from "../../core";
import type {Entity} from "../../core";

export type UiDockPartRole = "split" | "stack" | "page" | "preview";

export const UI_DOCK_PART_ROLES: Readonly<Record<UiDockPartRole, UiDockPartRole>> = {split: "split", stack: "stack", page: "page", preview: "preview"};

export class UiDockPart extends Component {
    public dock: Entity = NULL_ENTITY;
    public id = "";
    public role: UiDockPartRole = UI_DOCK_PART_ROLES.stack;
}
