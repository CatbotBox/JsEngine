import {Component} from "@jsengine/engine/core";
import type {SchemaEntry} from "@jsengine/engine/scene";

const EDITOR_CATEGORY = "Editor";
const DEFAULT_LOOK_ROLE = "panel";

export class EditorAppLookRole extends Component {
    public static readonly category = EDITOR_CATEGORY;

    public role = DEFAULT_LOOK_ROLE;
}

export const LOOK_ROLE_SCHEMA: SchemaEntry = {kind: "component", ctor: EditorAppLookRole, name: "EditorAppLookRole", fields: [{key: "role", kind: "string", nullable: false}]};
