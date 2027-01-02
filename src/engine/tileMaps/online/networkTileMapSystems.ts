import type {System, SystemCtor} from "../../core/system";
import {TilePieceReceiveSystem} from "./tilePieceReceiveSystem";
import {TilePieceSendSystem} from "./tilePieceSendSystem";

export const NETWORK_TILE_MAP_SYSTEMS: readonly SystemCtor<System>[] = [TilePieceSendSystem, TilePieceReceiveSystem];
