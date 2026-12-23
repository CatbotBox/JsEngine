import {EditorAppComponent} from "./editorAppComponent";

const DEFAULT_ACTION = "refresh";
const DEFAULT_PART = "name";

export class EditorAppDataAssetsNote extends EditorAppComponent {
}

export class EditorAppDataAssetsAction extends EditorAppComponent {
    public action = DEFAULT_ACTION;
}

export class EditorAppDataAssetsList extends EditorAppComponent {
}

export class EditorAppDataAssetsDetails extends EditorAppComponent {
}

export class EditorAppDataAssetRowPart extends EditorAppComponent {
    public part = DEFAULT_PART;
}
