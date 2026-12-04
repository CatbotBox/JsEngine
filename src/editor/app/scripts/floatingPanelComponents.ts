import {Component} from "@jsengine/engine/core";

export type FloatingPanelPartKind = "title" | "close" | "body" | "grip";

export const FLOATING_PANEL_PARTS: Readonly<Record<FloatingPanelPartKind, FloatingPanelPartKind>> = {title: "title", close: "close", body: "body", grip: "grip"};

const EDITOR_CATEGORY = "Editor";
const NO_PANEL = "";

export class EditorAppFloatingPanel extends Component {
    public static readonly category = EDITOR_CATEGORY;

    public panel = NO_PANEL;
}

export class EditorAppFloatingPanelPart extends Component {
    public static readonly category = EDITOR_CATEGORY;

    public panel = NO_PANEL;
    public part: string = FLOATING_PANEL_PARTS.body;
}
