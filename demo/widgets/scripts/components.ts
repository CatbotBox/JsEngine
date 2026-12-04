import {Component, NULL_ENTITY} from "@jsengine/engine/core";
import type {Entity} from "@jsengine/engine/core";

export const GALLERY_CATEGORY = "Gallery";
const DEFAULT_PANEL_MINIMUM_WIDTH = 10;
const DEFAULT_PANEL_MINIMUM_HEIGHT = 3;

export class GalleryList extends Component {
    public static readonly category = GALLERY_CATEGORY;

    public status: Entity = NULL_ENTITY;
}

export const ROOT_SIBLINGS_PARENT = -1;

export class GalleryTreeSiblings {
    public parent = ROOT_SIBLINGS_PARENT;
    public children: number[] = [];
}

export class GalleryTreeLabel {
    public key = 0;
    public label = "";
}

export class GalleryTreeEdits extends Component {
    public static readonly category = GALLERY_CATEGORY;

    public siblings: GalleryTreeSiblings[] = [];
    public labels: GalleryTreeLabel[] = [];
}

export class GalleryTreeView extends Component {
    public static readonly category = GALLERY_CATEGORY;
    public static readonly requires = [GalleryTreeEdits];

    public status: Entity = NULL_ENTITY;
}

export class GalleryMenus extends Component {
    public static readonly category = GALLERY_CATEGORY;

    public status: Entity = NULL_ENTITY;
}

export class GalleryInspector extends Component {
    public static readonly category = GALLERY_CATEGORY;

    public status: Entity = NULL_ENTITY;
}

export class GalleryInspectorField extends Component {
    public static readonly category = GALLERY_CATEGORY;

    public label = "";
}

export class GalleryDock extends Component {
    public static readonly category = GALLERY_CATEGORY;

    public status: Entity = NULL_ENTITY;
}

export class GalleryPanel extends Component {
    public static readonly category = GALLERY_CATEGORY;

    public panel = "";
    public title = "";
    public minimumWidth = DEFAULT_PANEL_MINIMUM_WIDTH;
    public minimumHeight = DEFAULT_PANEL_MINIMUM_HEIGHT;
}

export class GalleryConsole extends Component {
    public static readonly category = GALLERY_CATEGORY;
}

export class GalleryGrid extends Component {
    public static readonly category = GALLERY_CATEGORY;
}

export class GalleryLines extends Component {
    public static readonly category = GALLERY_CATEGORY;
}

export class GalleryTextArea extends Component {
    public static readonly category = GALLERY_CATEGORY;

    public status: Entity = NULL_ENTITY;
}
