import {Component} from "@jsengine/engine/core";
import {NO_CLIENT} from "../../model/projectGameView";

const EDITOR_CATEGORY = "Editor";
const DEFAULT_PANEL_MINIMUM_WIDTH = 10;
const DEFAULT_PANEL_MINIMUM_HEIGHT = 3;
const DEFAULT_CONSOLE_LEVEL = "log";
const DEFAULT_SCENE_VIEW = "scene";

export class EditorAppDock extends Component {
    public static readonly category = EDITOR_CATEGORY;
}

export class EditorAppGameView extends Component {
    public static readonly category = EDITOR_CATEGORY;

    public client = NO_CLIENT;
}

export class EditorAppSceneView extends Component {
    public static readonly category = EDITOR_CATEGORY;

    public view = DEFAULT_SCENE_VIEW;
}

export class EditorAppUiView extends Component {
    public static readonly category = EDITOR_CATEGORY;
}

export class EditorAppUiViewScreen extends Component {
    public static readonly category = EDITOR_CATEGORY;
}

export class EditorAppPlayState extends Component {
    public static readonly category = EDITOR_CATEGORY;
}

export class EditorAppConsole extends Component {
    public static readonly category = EDITOR_CATEGORY;
}

export class EditorAppConsoleRowPart extends Component {
    public static readonly category = EDITOR_CATEGORY;

    public part = "";
}

export class EditorAppConsoleLevelToggle extends Component {
    public static readonly category = EDITOR_CATEGORY;

    public level = DEFAULT_CONSOLE_LEVEL;
}

export class EditorAppConsoleCollapse extends Component {
    public static readonly category = EDITOR_CATEGORY;
}

export class EditorAppConsoleLevelFilter extends Component {
    public static readonly category = EDITOR_CATEGORY;

    public level = DEFAULT_CONSOLE_LEVEL;
}

export class EditorAppConsoleCollapseButton extends Component {
    public static readonly category = EDITOR_CATEGORY;
}

export class EditorAppConsoleCountPill extends Component {
    public static readonly category = EDITOR_CATEGORY;

    public level = DEFAULT_CONSOLE_LEVEL;
}

export class EditorAppConsoleCount extends Component {
    public static readonly category = EDITOR_CATEGORY;

    public level = DEFAULT_CONSOLE_LEVEL;
}

export class EditorAppConsoleSearch extends Component {
    public static readonly category = EDITOR_CATEGORY;
}

export class EditorAppConsoleClear extends Component {
    public static readonly category = EDITOR_CATEGORY;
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

export class EditorAppHierarchy extends Component {
    public static readonly category = EDITOR_CATEGORY;
}

export class EditorAppHierarchySearch extends Component {
    public static readonly category = EDITOR_CATEGORY;
}

export class EditorAppHierarchyCount extends Component {
    public static readonly category = EDITOR_CATEGORY;
}

export class EditorAppHierarchyCreate extends Component {
    public static readonly category = EDITOR_CATEGORY;
}

export class EditorAppHierarchyStartBadge extends Component {
    public static readonly category = EDITOR_CATEGORY;
}
