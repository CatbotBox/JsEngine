import {Component, System, Unchanged} from "@jsengine/engine/core";
import type {Entity} from "@jsengine/engine/core";
import {AfterPhysicsSystemGroup} from "@jsengine/engine/physics";
import type {SpriteImage} from "@jsengine/engine/rendering/2d";
import {NOT_IN_TREE, UiImage, UiSize, UiTreeIndex} from "@jsengine/engine/ui";
import {MarbleUiStyle} from "../generated/resources";
import {MARBLE_CATEGORY} from "./components";

export const PictureName = {
    Wordmark: "wordmark",
    Medal: "medal",
    EmptyMedal: "emptyMedal",
    Gem: "gem",
    Lock: "lock",
} as const;

export type PictureName = typeof PictureName[keyof typeof PictureName];

export class UiPicture extends Component {
    public static readonly category = MARBLE_CATEGORY;

    public picture: PictureName = PictureName.Medal;
    public columns = 1;
}

const PX_PER_COLUMN = 8;
const PX_PER_ROW = 16;
const LARGEST_OVERSIZE = 1.1;
const PICTURE_ROWS = {read: {picture: UiPicture}, write: {image: UiImage, size: UiSize}};
const WITH_ENTITIES = {includeEntity: true} as const;

type PictureSize = Pick<SpriteImage, "sizeX" | "sizeY">;

export interface FittedPicture<Picture> {
    readonly picture: Picture;
    readonly widthPx: number;
    readonly heightPx: number;
}

interface PictureRow {
    readonly entity: Entity;
    readonly picture: Readonly<Pick<UiPicture, "picture" | "columns">>;
    readonly image: UiImage;
    readonly size: UiSize;
}

export function fittedPicture<Picture extends PictureSize>(pictures: readonly Picture[], wantedPx: number): FittedPicture<Picture> {
    const roomPx = wantedPx * LARGEST_OVERSIZE;
    let largest: Picture | undefined;
    for (const picture of pictures) {
        if (picture.sizeX <= roomPx && (largest === undefined || picture.sizeX > largest.sizeX)) largest = picture;
    }
    if (largest === undefined) return {picture: pictures[0], widthPx: wantedPx, heightPx: wantedPx * pictures[0].sizeY / pictures[0].sizeX};
    const wholeTimes = Math.floor(roomPx / largest.sizeX);
    return {picture: largest, widthPx: largest.sizeX * wholeTimes, heightPx: largest.sizeY * wholeTimes};
}

export class MarbleUiPictureSystem extends System {
    private readonly _pictures = this.createEntityQuery([UiPicture, UiImage, UiSize]);
    private _style!: MarbleUiStyle;
    private _tree!: UiTreeIndex;

    protected override systemGroup() {
        return AfterPhysicsSystemGroup;
    }

    protected onCreate(): void {
        this.requireResourceForUpdate(MarbleUiStyle);
        this.requireResourceForUpdate(UiTreeIndex);
        this.requireAnyForUpdate(this._pictures);
    }

    onUpdate(): void {
        this._style = this.world.resources.get(MarbleUiStyle);
        this._tree = this.world.resources.get(UiTreeIndex);
        this._pictures.stream(PICTURE_ROWS, WITH_ENTITIES).consume(this.show);
    }

    private readonly show = ({entity, picture, image, size}: PictureRow): typeof Unchanged | undefined => {
        const node = this._tree.indexOf(entity);
        if (node === NOT_IN_TREE) return Unchanged;
        const scale = this._tree.scaleOf(node), fitted = fittedPicture(this._style.pictures[picture.picture], picture.columns * scale * PX_PER_COLUMN);
        const width = fitted.widthPx / (scale * PX_PER_COLUMN), height = fitted.heightPx / (scale * PX_PER_ROW);
        if (image.image === fitted.picture && size.width === width && size.height === height) return Unchanged;
        image.image = fitted.picture;
        size.width = width;
        size.height = height;
        return undefined;
    };
}
