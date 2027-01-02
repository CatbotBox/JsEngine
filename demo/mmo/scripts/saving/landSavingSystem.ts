import {BeforeTranslationSystemGroup, NetworkRoles, Resource, System} from "@jsengine/engine/core";
import type {SystemCtor} from "@jsengine/engine/core";
import {PredictedSimulationGroup} from "@jsengine/engine/network";
import {openSavedWorld, SavedWorld} from "@jsengine/engine/savedWorlds";
import {SavedTileMap} from "@jsengine/engine/tileMaps/saving";
import {LandTiles} from "../land/landTiles";
import {isServing, playsAlone} from "../session";
import {UNDERWORKS_WORLD} from "./savedDiggers";

const LAND_NAME = "land";

export class SavedLand extends Resource {
    public constructor(public readonly tiles: SavedTileMap) {
        super();
    }
}

export class LandSavingSystem extends System {
    public override networkRoles(): NetworkRoles {
        return NetworkRoles.Server;
    }

    protected override systemGroup() {
        return BeforeTranslationSystemGroup;
    }

    public override updateAfter(): readonly SystemCtor<System>[] {
        return [PredictedSimulationGroup];
    }

    protected override onCreate(): void {
        openSavedWorld(this.world, UNDERWORKS_WORLD);
        this.requireResourceForUpdate(SavedWorld);
    }

    public onUpdate(): void {
        const {resources} = this.world, saved = resources.tryGet(SavedLand);
        if (!isServing(this.world) && !playsAlone(this.world)) return;
        if (saved !== undefined) {
            saved.tiles.saveChanges();
            return;
        }
        const tiles = resources.getOrCreate(LandTiles);
        if (tiles.find(this.world) && !tiles.isEmpty) resources.insert(new SavedLand(new SavedTileMap(resources.get(SavedWorld), tiles.shown, LAND_NAME)));
    }
}
