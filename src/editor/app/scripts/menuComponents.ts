import {EditorAppComponent} from "./editorAppComponent";

const NO_MENU = "";

export class EditorAppMenuBar extends EditorAppComponent {
}

export class EditorAppStatusMessage extends EditorAppComponent {
}

export class EditorAppDocumentTitle extends EditorAppComponent {
}

export class EditorAppCommandPalette extends EditorAppComponent {
}

export class EditorAppSceneChooser extends EditorAppComponent {
}

export class EditorAppToolbarMenu extends EditorAppComponent {
    public menu = NO_MENU;
}

export class EditorAppGameStats extends EditorAppComponent {
}
