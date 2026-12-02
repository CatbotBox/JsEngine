import {Component} from "@jsengine/engine/core";

const EDITOR_CATEGORY = "Editor";
const DEFAULT_PANEL_MINIMUM_WIDTH = 10;
const DEFAULT_PANEL_MINIMUM_HEIGHT = 3;
const NO_CONSOLE_ROW = -1;

export class EditorAppDock extends Component {
    public static readonly category = EDITOR_CATEGORY;
}

export class EditorAppGameView extends Component {
    public static readonly category = EDITOR_CATEGORY;
}

export class EditorAppPlayState extends Component {
    public static readonly category = EDITOR_CATEGORY;
}

export class EditorAppConsole extends Component {
    public static readonly category = EDITOR_CATEGORY;
}

export class EditorAppConsoleRow extends Component {
    public static readonly category = EDITOR_CATEGORY;

    public index = NO_CONSOLE_ROW;
}

export class EditorAppCommandButton extends Component {
    public static readonly category = EDITOR_CATEGORY;

    public command = "";
}

export class EditorAppPanel extends Component {
    public static readonly category = EDITOR_CATEGORY;

    public panel = "";
    public title = "";
    public minimumWidth = DEFAULT_PANEL_MINIMUM_WIDTH;
    public minimumHeight = DEFAULT_PANEL_MINIMUM_HEIGHT;
}
