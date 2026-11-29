import {Component, NULL_ENTITY} from "@jsengine/engine/core";
import type {Entity} from "@jsengine/engine/core";

const GALLERY_CATEGORY = "Gallery";

export class GalleryList extends Component {
    public static readonly category = GALLERY_CATEGORY;

    public status: Entity = NULL_ENTITY;
}

export class GalleryTreeView extends Component {
    public static readonly category = GALLERY_CATEGORY;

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
