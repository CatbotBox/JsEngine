import type {SpriteImage} from "../rendering/2d/spriteImage";
import {sampleCellOf, TilePictures} from "./tilePictures";
import type {TileSet} from "./tileSet";

export const TileNeighbours = {
    AllTheSame: "allTheSame",
    NoneTheSame: "noneTheSame",
} as const;

export type TileNeighbours = typeof TileNeighbours[keyof typeof TileNeighbours];

export function tilePicture(tileSet: TileSet, tileName: string, neighbours: TileNeighbours = TileNeighbours.AllTheSame): SpriteImage | undefined {
    const kind = tileSet.kindNamed(tileName);
    if (kind === undefined) throw new Error(`tilePicture: the tile set has no tile "${tileName}"; it has ${tileSet.tiles.map(({name}) => `"${name}"`).join(", ")}`);
    return TilePictures.of(tileSet)?.pictureOf(neighbours === TileNeighbours.AllTheSame ? sampleCellOf(kind) : kind.cell);
}
