import {BeforeTranslationSystemGroup, commandBufferOf, NetworkRoles, System} from "@jsengine/engine/core";
import {Sprite} from "@jsengine/engine/rendering/2d";
import {PrefabSpawner, requirePrefab} from "@jsengine/engine/scene";
import {sampleCellOf, TilePictures} from "@jsengine/engine/tileMaps";
import {refusedTilesIn} from "@jsengine/engine/tileMaps/online";
import {LocalPosition} from "@jsengine/engine/translation";
import {UnderworksConfig} from "../../generated/resources";
import {UNDERWORKS_CONFIG_FILE} from "../session";

const HALF = 0.5;
const REFUSED_PREFAB_FIELD = "UnderworksConfig.clearing.refusedPrefab";

export class RefusedTileSystem extends System {
    private _pictures: TilePictures | undefined;

    public override networkRoles(): NetworkRoles {
        return NetworkRoles.Client;
    }

    protected override systemGroup() {
        return BeforeTranslationSystemGroup;
    }

    protected override onCreate(): void {
        this.requireResourceForUpdate(UnderworksConfig);
    }

    public onUpdate(): void {
        for (const {map: {leftUnits, topUnits, tileSet}, column, row, shown} of refusedTilesIn(this.world)) {
            const kind = shown === undefined ? undefined : tileSet?.kindNamed(shown);
            if (tileSet?.image === undefined || kind === undefined) continue;
            if (this._pictures?.sheet !== tileSet.image) this._pictures = new TilePictures(tileSet, tileSet.image);
            const prefab = requirePrefab(this.world.resources.get(UnderworksConfig).clearing.refusedPrefab, REFUSED_PREFAB_FIELD, UNDERWORKS_CONFIG_FILE);
            const spawned = this.world.resources.get(PrefabSpawner).spawn(commandBufferOf(this.world), prefab), position = spawned.rootComponent(LocalPosition);
            spawned.rootComponent(Sprite).image = this._pictures.pictureOf(sampleCellOf(kind));
            position.x = leftUnits + (column + HALF) * tileSet.tileWidthUnits;
            position.y = topUnits + (row + HALF) * tileSet.tileHeightUnits;
        }
    }
}
