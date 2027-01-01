import {Component} from "@jsengine/engine/core";
import type {EntityQuery, World} from "@jsengine/engine/core";
import {Color, resolveTextColorRgb} from "@jsengine/engine/rendering";
import {UiImage} from "@jsengine/engine/ui";
import {MarbleConfig, MarbleMedal, MarbleUiStyle} from "../generated/resources";
import {MARBLE_CATEGORY} from "./components";
import {PictureName, UiPicture} from "./uiPictures";

export class MedalPicture extends Component {
    public static readonly category = MARBLE_CATEGORY;
}

const MEDAL_ROWS = {write: {picture: UiPicture, image: UiImage}};
const WITH_DISABLED = {includeDisabled: true} as const;

type Tint = UiImage["tint"];

export function medalTintOf(config: MarbleConfig, style: MarbleUiStyle, medal: MarbleMedal): Tint {
    return medal === MarbleMedal.None ? style.emptyIconTint : resolveTextColorRgb(config.medalColors[medal], Color.WHITE);
}

export function medalPictureNameOf(medal: MarbleMedal): PictureName {
    return medal === MarbleMedal.None ? PictureName.EmptyMedal : PictureName.Medal;
}

export class MedalPictures {
    public constructor(private readonly pictures: EntityQuery<[typeof MedalPicture, typeof UiPicture, typeof UiImage]>) {
    }

    public show(world: World, medal: MarbleMedal): void {
        const tint = medalTintOf(world.resources.get(MarbleConfig), world.resources.get(MarbleUiStyle), medal), name = medalPictureNameOf(medal);
        this.pictures.stream(MEDAL_ROWS, WITH_DISABLED).consume(({picture, image}) => {
            picture.picture = name;
            image.tint = tint;
        });
    }
}
