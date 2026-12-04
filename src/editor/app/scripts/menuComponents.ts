import {Component} from "@jsengine/engine/core";

const EDITOR_CATEGORY = "Editor";
const NO_MENU = "";

export class EditorAppMenuBar extends Component {
    public static readonly category = EDITOR_CATEGORY;
}

export class EditorAppCommandPalette extends Component {
    public static readonly category = EDITOR_CATEGORY;
}

export class EditorAppSceneChooser extends Component {
    public static readonly category = EDITOR_CATEGORY;
}

export class EditorAppToolbarMenu extends Component {
    public static readonly category = EDITOR_CATEGORY;

    public menu = NO_MENU;
}

export class EditorAppGameStats extends Component {
    public static readonly category = EDITOR_CATEGORY;
}
