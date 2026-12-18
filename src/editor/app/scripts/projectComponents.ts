import {Component} from "@jsengine/engine/core";

const EDITOR_CATEGORY = "Editor";
const NO_COMMAND = "";
const NO_PART = "";

export const PROJECT_ITEM_PARTS = {name: "name", badge: "badge", badgeText: "badgeText", badgeImage: "badgeImage", thumbnail: "thumbnail", thumbnailImage: "thumbnailImage"} as const;

export class EditorAppProjectFolders extends Component {
    public static readonly category = EDITOR_CATEGORY;
}

export class EditorAppProjectItems extends Component {
    public static readonly category = EDITOR_CATEGORY;
}

export class EditorAppProjectSearch extends Component {
    public static readonly category = EDITOR_CATEGORY;
}

export class EditorAppProjectPath extends Component {
    public static readonly category = EDITOR_CATEGORY;
}

export class EditorAppProjectEmpty extends Component {
    public static readonly category = EDITOR_CATEGORY;
}

export class EditorAppProjectCommand extends Component {
    public static readonly category = EDITOR_CATEGORY;

    public command = NO_COMMAND;
}

export class EditorAppProjectItemPart extends Component {
    public static readonly category = EDITOR_CATEGORY;

    public part = NO_PART;
}
