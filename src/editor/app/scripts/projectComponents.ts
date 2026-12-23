import {EditorAppComponent} from "./editorAppComponent";

const NO_COMMAND = "";
const NO_PART = "";

export const PROJECT_ITEM_PARTS = {item: "item", name: "name", badge: "badge", badgeText: "badgeText", badgeImage: "badgeImage", thumbnail: "thumbnail", thumbnailImage: "thumbnailImage"} as const;

export class EditorAppProjectFolders extends EditorAppComponent {
}

export class EditorAppProjectItems extends EditorAppComponent {
}

export class EditorAppProjectSearch extends EditorAppComponent {
}

export class EditorAppProjectPath extends EditorAppComponent {
}

export class EditorAppProjectEmpty extends EditorAppComponent {
}

export class EditorAppProjectCommand extends EditorAppComponent {
    public command = NO_COMMAND;
}

export class EditorAppProjectItemPart extends EditorAppComponent {
    public part = NO_PART;
}
