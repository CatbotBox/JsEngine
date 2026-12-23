import {describe, expect, test} from "../../engine/testing/harness";
import {ProjectWorldFrames} from "./projectWorldFrames";
import {GameSizedView} from "./projectUiView";

const BACKEND = "pixels";

function opened(): {readonly game: ProjectWorldFrames, readonly own: ProjectWorldFrames, readonly sizing: GameSizedView} {
    const game = new ProjectWorldFrames(BACKEND);
    return {game, own: new ProjectWorldFrames(BACKEND), sizing: new GameSizedView(game, BACKEND)};
}

describe("the UI view's size", () => {
    test("is the Game view's, also after that is hidden", () => {
        const {game, own, sizing} = opened();
        own.show(300, 200);
        game.show(800, 600);
        expect(sizing.surfaceSize(own)).toEqual({kind: "pixels", widthPx: 800, heightPx: 600});
        game.hide();
        expect(sizing.surfaceSize(own)).toEqual({kind: "pixels", widthPx: 800, heightPx: 600});
    });

    test("is its own first size until the Game view has been shown", () => {
        const {game, own, sizing} = opened();
        own.show(300, 200);
        sizing.surfaceSize(own);
        own.show(600, 400);
        expect([sizing.surfaceSize(own), sizing.gameSurface]).toEqual([{kind: "pixels", widthPx: 300, heightPx: 200}, {kind: "pixels", widthPx: 300, heightPx: 200}]);
        game.show(800, 600);
        expect(sizing.surfaceSize(own)).toEqual({kind: "pixels", widthPx: 800, heightPx: 600});
    });

    test("is nothing while the view itself is hidden", () => {
        const {game, own, sizing} = opened();
        game.show(800, 600);
        expect(sizing.surfaceSize(own)).toEqual({kind: "pixels", widthPx: 0, heightPx: 0});
    });
});
