import type {World} from "@jsengine/engine/core";
import type {SpriteImage} from "@jsengine/engine/rendering/2d";
import {DocsReader} from "../../generated/resources";

export type PictureFinder = (path: string) => SpriteImage | undefined;

export function pictureFinderOf(world: World): PictureFinder {
    const {pictures} = world.resources.get(DocsReader);
    return path => pictures.find(picture => picture?.sourcePath === path || picture?.sourcePath?.endsWith(`/${path}`) === true);
}
