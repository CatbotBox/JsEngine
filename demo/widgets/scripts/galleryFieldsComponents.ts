import {Component, NULL_ENTITY} from "@jsengine/engine/core";
import {Color} from "@jsengine/engine/rendering";
import type {Entity} from "@jsengine/engine/core";
import {GALLERY_CATEGORY} from "./components";

export class GalleryFields extends Component {
    public static readonly category = GALLERY_CATEGORY;

    public status: Entity = NULL_ENTITY;
    public picked: Entity = NULL_ENTITY;
}

export class GalleryFieldsMenu extends Component {
    public static readonly category = GALLERY_CATEGORY;
}

export class GallerySampleField extends Component {
    public static readonly category = GALLERY_CATEGORY;

    public key = "";
}

export class GallerySample extends Component {
    public static readonly category = GALLERY_CATEGORY;

    public label = "";
    public enabled = true;
    public speed = 0;
    public x = 0;
    public y = 0;
    public z = 0;
    public visible = true;
    public layer = 0;
    public tint = Color.BLACK;
}
