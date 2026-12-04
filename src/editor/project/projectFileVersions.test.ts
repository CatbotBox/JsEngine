import {describe, expect, test} from "../../engine/testing/harness";
import {entityTagOf, ProjectFileConflictError, projectFileVersionOf, throwIfVersionDiffers, versionOfEntityTag} from "./projectFileVersions";

const SHA256_OF_ABC = "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad";

describe("project file versions", () => {
    test("a version is the SHA-256 of the bytes, the same for text and its UTF-8 encoding", async () => {
        expect(await projectFileVersionOf("abc")).toBe(SHA256_OF_ABC);
        expect(await projectFileVersionOf(new TextEncoder().encode("abc"))).toBe(SHA256_OF_ABC);
    });

    test("entity tags quote the version and read back from strong, weak and bare forms", () => {
        expect(entityTagOf("v1")).toBe("\"v1\"");
        expect(["\"v1\"", "W/\"v1\"", " v1 "].map(versionOfEntityTag)).toEqual(["v1", "v1", "v1"]);
    });

    test("an expected version that differs throws a conflict carrying the current one, and no expectation never throws", () => {
        expect(() => throwIfVersionDiffers("a.json", "v2", undefined)).not.toThrow();
        expect(() => throwIfVersionDiffers("a.json", "v2", "v2")).not.toThrow();
        let conflict: unknown;
        try {
            throwIfVersionDiffers("a.json", null, "v1");
        } catch (error) {
            conflict = error;
        }
        expect(conflict instanceof ProjectFileConflictError ? [conflict.path, conflict.currentVersionOrNullIfMissing] : conflict).toEqual(["a.json", null]);
    });
});
