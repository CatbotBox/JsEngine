import {Resource} from "@jsengine/engine/core";
import type {ProjectPanel} from "../../model/projectPanel";
import type {CommandUiMenu} from "./commandMenuItems";
import {ProjectFolderTree} from "./projectFolderTree";

const NOT_SHOWN = -1;
const NO_THUMBNAILS = 0;

export class EditorAppProjectPanel extends Resource {
    public readonly folders = new ProjectFolderTree();
    public menu: CommandUiMenu | undefined = undefined;
    public shownPanel: ProjectPanel | undefined = undefined;
    public shownListing = NOT_SHOWN;
    public shownSelection = NOT_SHOWN;
    public shownFolder: string | undefined = undefined;
    public reveals = 0;
    public shownReveals = 0;
    public thumbnailsArrived = NO_THUMBNAILS;

    public forget(): void {
        this.shownPanel = undefined;
        this.shownListing = NOT_SHOWN;
        this.shownSelection = NOT_SHOWN;
        this.shownFolder = undefined;
    }
}
