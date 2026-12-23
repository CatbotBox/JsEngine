import {EditorAppComponent} from "./editorAppComponent";

export type FloatingPanelPartKind = "title" | "close" | "body" | "grip";

export const FLOATING_PANEL_PARTS: Readonly<Record<FloatingPanelPartKind, FloatingPanelPartKind>> = {title: "title", close: "close", body: "body", grip: "grip"};

const NO_PANEL = "";

export class EditorAppFloatingPanel extends EditorAppComponent {
    public panel = NO_PANEL;
}

export class EditorAppFloatingPanelPart extends EditorAppComponent {
    public panel = NO_PANEL;
    public part: string = FLOATING_PANEL_PARTS.body;
}
