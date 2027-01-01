import {System, Unchanged} from "@jsengine/engine/core";
import type {SystemCtor} from "@jsengine/engine/core";
import {AfterPhysicsSystemGroup} from "@jsengine/engine/physics";
import {UiImage} from "@jsengine/engine/ui";
import {MarbleConfig, MarbleMedal, MarbleUiStyle} from "../generated/resources";
import {medalPictureNameOf, medalTintOf} from "./medalPictures";
import {LevelCell} from "./menuComponents";
import {isLevelUnlocked, levelRecordAt, marbleProgressOf} from "./progress";
import type {MarbleProgressData} from "./saveDocument";
import {MarbleUiPictureSystem, PictureName, UiPicture} from "./uiPictures";

const HIDDEN = 0;
const SHOWN = 1;
const AWARD_ROWS = {read: {cell: LevelCell}, write: {picture: UiPicture, image: UiImage}};

interface AwardRow {
    readonly cell: Readonly<Pick<LevelCell, "levelIndex">>;
    readonly picture: UiPicture;
    readonly image: UiImage;
}

export class MarbleLevelAwardSystem extends System {
    private readonly _awards = this.createEntityQuery([LevelCell, UiPicture, UiImage]);
    private _config!: MarbleConfig;
    private _style!: MarbleUiStyle;
    private _progress!: MarbleProgressData;

    protected override systemGroup() {
        return AfterPhysicsSystemGroup;
    }

    override updateBefore(): readonly SystemCtor<System>[] {
        return [MarbleUiPictureSystem];
    }

    protected onCreate(): void {
        this.requireResourceForUpdate(MarbleConfig);
        this.requireResourceForUpdate(MarbleUiStyle);
        this.requireAnyForUpdate(this._awards);
    }

    onUpdate(): void {
        this._config = this.world.resources.get(MarbleConfig);
        this._style = this.world.resources.get(MarbleUiStyle);
        this._progress = marbleProgressOf(this.world).data;
        this._awards.stream(AWARD_ROWS).consume(this.show);
    }

    private readonly show = ({cell, picture, image}: AwardRow): typeof Unchanged | undefined => {
        const config = this._config, opacity = config.levels[cell.levelIndex] === undefined ? HIDDEN : SHOWN;
        const locked = !isLevelUnlocked(config, this._progress, cell.levelIndex);
        const medal = locked ? MarbleMedal.None : levelRecordAt(config, this._progress, cell.levelIndex)?.bestMedal ?? MarbleMedal.None;
        const name = locked ? PictureName.Lock : medalPictureNameOf(medal), tint = medalTintOf(config, this._style, medal);
        if (picture.picture === name && image.tint === tint && image.opacity === opacity) return Unchanged;
        picture.picture = name;
        image.tint = tint;
        image.opacity = opacity;
        return undefined;
    };
}
