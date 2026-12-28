import {describe, expect, test} from "../../engine/testing/harness";
import {contentTypeOf} from "./webDistFiles";

describe("content types of site files", () => {
    test("a web app manifest has the type browsers expect, in any case", () => {
        expect(["tanks/app.webmanifest", "APP.WEBMANIFEST"].map(contentTypeOf)).toEqual(["application/manifest+json; charset=utf-8", "application/manifest+json; charset=utf-8"]);
    });

    test("sounds, icons and pictures have the type browsers expect", () => {
        expect(["hum.wav", "song.ogg", "favicon.ico", "logo.svg", "picture.webp"].map(contentTypeOf)).toEqual(["audio/wav", "audio/ogg", "image/x-icon", "image/svg+xml; charset=utf-8", "image/webp"]);
    });

    test("known files have their type, and any other is plain bytes", () => {
        expect(["index.html", "app-icons/any-192.png", "level.bin"].map(contentTypeOf)).toEqual(["text/html; charset=utf-8", "image/png", "application/octet-stream"]);
    });
});
