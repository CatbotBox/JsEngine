import {describe, expect, test} from "../../engine/testing/harness";
import {gameServerFlags, gameServerOfFlags} from "./gameServerFiles";

function flagsReader(flags: readonly string[]): (name: string) => string | undefined {
    return name => flags.find(flag => flag.startsWith(`--${name}=`))?.slice(`--${name}=`.length);
}

describe("game server launch flags", () => {
    const FILES = {script: "/dist/desktop/game-servers/tanks.js", dataDirectory: "/dist/web/my game=1"};

    test("reach the window unchanged", () => {
        expect(gameServerOfFlags(flagsReader(gameServerFlags(FILES)))).toEqual(FILES);
    });

    test("a window without both of them has no game server", () => {
        for (const flags of [[], ...gameServerFlags(FILES).map(flag => [flag])]) expect(gameServerOfFlags(flagsReader(flags))).toBe(undefined);
    });
});
