import {Component} from "@jsengine/engine/core";

const EDITOR_CATEGORY = "Editor";
const DEFAULT_ACTION = "refresh";
const DEFAULT_PART = "name";

export class EditorAppDataAssetsNote extends Component {
    public static readonly category = EDITOR_CATEGORY;
}

export class EditorAppDataAssetsAction extends Component {
    public static readonly category = EDITOR_CATEGORY;

    public action = DEFAULT_ACTION;
}

export class EditorAppDataAssetsList extends Component {
    public static readonly category = EDITOR_CATEGORY;
}

export class EditorAppDataAssetsDetails extends Component {
    public static readonly category = EDITOR_CATEGORY;
}

export class EditorAppDataAssetRowPart extends Component {
    public static readonly category = EDITOR_CATEGORY;

    public part = DEFAULT_PART;
}
