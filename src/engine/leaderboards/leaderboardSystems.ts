import type {System, SystemCtor} from "../core/system";
import {LeaderboardConnectSystem} from "./leaderboardConnectSystem";

export const LEADERBOARD_SYSTEMS: readonly SystemCtor<System>[] = [LeaderboardConnectSystem];
