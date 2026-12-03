import {Component} from "@jsengine/engine/core";
import type {SchemaEntry} from "@jsengine/engine/scene";

const EDITOR_CATEGORY = "Editor";
const DEFAULT_LOOK_ROLE = "panel";
const DEFAULT_ONLY_LOOK = "window";

export class EditorAppLookRole extends Component {
    public static readonly category = EDITOR_CATEGORY;

    public role = DEFAULT_LOOK_ROLE;
}

export class EditorAppLookOnly extends Component {
    public static readonly category = EDITOR_CATEGORY;

    public look = DEFAULT_ONLY_LOOK;
}

export const LOOK_ROLE_SCHEMA: SchemaEntry = {kind: "component", ctor: EditorAppLookRole, name: "EditorAppLookRole", fields: [{key: "role", kind: "string", nullable: false}]};
export const LOOK_ONLY_SCHEMA: SchemaEntry = {kind: "component", ctor: EditorAppLookOnly, name: "EditorAppLookOnly", fields: [{key: "look", kind: "string", nullable: false}]};
