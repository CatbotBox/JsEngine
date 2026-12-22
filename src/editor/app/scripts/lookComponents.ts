import type {SchemaEntry} from "@jsengine/engine/scene";
import {EditorAppComponent} from "./editorAppComponent";

const DEFAULT_LOOK_ROLE = "panel";
const DEFAULT_ONLY_LOOK = "window";
const DEFAULT_LOOK_SPACING = "panelToolbar";

export class EditorAppLookRole extends EditorAppComponent {
    public role = DEFAULT_LOOK_ROLE;
}

export class EditorAppLookOnly extends EditorAppComponent {
    public look = DEFAULT_ONLY_LOOK;
}

export class EditorAppLookSpacing extends EditorAppComponent {
    public spacing = DEFAULT_LOOK_SPACING;
}

export class EditorAppDropdownChevron extends EditorAppComponent {
}

export const LOOK_ROLE_SCHEMA: SchemaEntry = {kind: "component", ctor: EditorAppLookRole, name: "EditorAppLookRole", fields: [{key: "role", kind: "string", nullable: false}]};
export const LOOK_ONLY_SCHEMA: SchemaEntry = {kind: "component", ctor: EditorAppLookOnly, name: "EditorAppLookOnly", fields: [{key: "look", kind: "string", nullable: false}]};
export const LOOK_SPACING_SCHEMA: SchemaEntry = {kind: "component", ctor: EditorAppLookSpacing, name: "EditorAppLookSpacing", fields: [{key: "spacing", kind: "string", nullable: false}]};
