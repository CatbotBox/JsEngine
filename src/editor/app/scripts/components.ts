import {NO_CLIENT} from "../../model/projectGameView";
import type {UiViewZoomAction} from "../../model/uiViewZoom";
import {EditorAppComponent} from "./editorAppComponent";

const DEFAULT_PANEL_MINIMUM_WIDTH = 10;
const DEFAULT_PANEL_MINIMUM_HEIGHT = 3;
const DEFAULT_CONSOLE_LEVEL = "log";
const DEFAULT_SCENE_VIEW = "scene";

export class EditorAppDock extends EditorAppComponent {
}

export class EditorAppGameView extends EditorAppComponent {
    public client = NO_CLIENT;
}

export class EditorAppGameCameraNotice extends EditorAppComponent {
}

export class EditorAppWorldTroubleNotice extends EditorAppComponent {
}

export class EditorAppWorldTroubleText extends EditorAppComponent {
}

export class EditorAppServerTroubleNotice extends EditorAppComponent {
}

export class EditorAppServerTroubleText extends EditorAppComponent {
}

export class EditorAppServerTroublePairing extends EditorAppComponent {
}

export class EditorAppSceneView extends EditorAppComponent {
    public view = DEFAULT_SCENE_VIEW;
}

export class EditorAppSceneProblem extends EditorAppComponent {
}

export class EditorAppEmitterButtons extends EditorAppComponent {
}

export class EditorAppTilePalette extends EditorAppComponent {
}

export class EditorAppTileList extends EditorAppComponent {
}

export class EditorAppTileName extends EditorAppComponent {
}

export class EditorAppUiView extends EditorAppComponent {
}

export class EditorAppUiViewScreen extends EditorAppComponent {
}

export class EditorAppUiViewOverlay extends EditorAppComponent {
}

export class EditorAppUiViewZoom extends EditorAppComponent {
    public action: UiViewZoomAction = "actual";
}

export class EditorAppPlayState extends EditorAppComponent {
}

export class EditorAppConsole extends EditorAppComponent {
}

export class EditorAppConsoleRowPart extends EditorAppComponent {
    public part = "";
}

export class EditorAppConsoleLevelToggle extends EditorAppComponent {
    public level = DEFAULT_CONSOLE_LEVEL;
}

export class EditorAppConsoleCollapse extends EditorAppComponent {
}

export class EditorAppConsoleLevelFilter extends EditorAppComponent {
    public level = DEFAULT_CONSOLE_LEVEL;
}

export class EditorAppConsoleCollapseButton extends EditorAppComponent {
}

export class EditorAppConsoleCountPill extends EditorAppComponent {
    public level = DEFAULT_CONSOLE_LEVEL;
}

export class EditorAppConsoleCount extends EditorAppComponent {
    public level = DEFAULT_CONSOLE_LEVEL;
}

export class EditorAppConsoleSearch extends EditorAppComponent {
}

export class EditorAppConsoleClear extends EditorAppComponent {
}

export class EditorAppCommandButton extends EditorAppComponent {
    public command = "";
}

export class EditorAppPanel extends EditorAppComponent {
    public panel = "";
    public title = "";
    public minimumWidth = DEFAULT_PANEL_MINIMUM_WIDTH;
    public minimumHeight = DEFAULT_PANEL_MINIMUM_HEIGHT;
}

export class EditorAppHierarchy extends EditorAppComponent {
}

export class EditorAppHierarchySearch extends EditorAppComponent {
}

export class EditorAppHierarchyCount extends EditorAppComponent {
}

export class EditorAppHierarchyCreate extends EditorAppComponent {
}

export class EditorAppHierarchyStartBadge extends EditorAppComponent {
}
