import {describe, expect, test} from "../../engine/testing/harness";
import type * as Fs from "fs";
import type * as Path from "path";
import {certificateFingerprint, normalizedFingerprint, sameFingerprint} from "./certificateFingerprints";

const fs = require("fs") as typeof Fs;
const path = require("path") as typeof Path;

const CERTIFICATE_PATH = path.join(__dirname, "..", "..", "..", "tests", "support", "tls", "shareTest.cert.pem");
const PRINTED = "EE:61:B5:B5:C4:15:1A:C6:74:7E:48:64:82:85:85:6B:A0:89:DB:98:A1:1C:12:C2:3C:7C:11:A6:C0:44:A5:70";
const PLAIN_HEX = PRINTED.replace(/:/g, "").toLowerCase();
const ELECTRON_FORM = `sha256/${Buffer.from(PLAIN_HEX, "hex").toString("base64")}`;

describe("certificate fingerprints", () => {
    test("a certificate's SHA-256 fingerprint reads as colon-separated upper-case hex pairs, as openssl prints it", () => {
        expect(certificateFingerprint(fs.readFileSync(CERTIFICATE_PATH, "utf8"))).toBe(PRINTED);
    });

    test("pins typed as colon hex, plain hex in either case or Electron's sha256/base64 all mean the same fingerprint", () => {
        expect([normalizedFingerprint(PRINTED), normalizedFingerprint(` ${PLAIN_HEX} `), normalizedFingerprint(ELECTRON_FORM)]).toEqual([PRINTED, PRINTED, PRINTED]);
        expect([sameFingerprint(ELECTRON_FORM, PLAIN_HEX), sameFingerprint(PRINTED, PRINTED.replace("EE", "EF"))]).toEqual([true, false]);
    });

    test("anything but 32 bytes of hex or base64 is not a fingerprint", () => {
        expect([normalizedFingerprint("AB:CD"), normalizedFingerprint(`${PLAIN_HEX}zz`), normalizedFingerprint("sha256/AAAA"), normalizedFingerprint("")]).toEqual([undefined, undefined, undefined, undefined]);
        expect(sameFingerprint("nonsense", "nonsense")).toBe(false);
    });
});
