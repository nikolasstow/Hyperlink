/**
 * The print gate's state as the app decodes it. The three views are the
 * relay's own JSON (saturn-uploader \`PrintGate.view\`, feat/print-gate
 * f5805f2): a failed print with an approved file waiting, the printer marked
 * ready, and a print on the plate.
 */
import { Schema } from "effect";
import { describe, expect, it } from "vitest";
import { agoOf, GATE_NOT_DEPLOYED, gateProblemOf, GateView, lastPrintFailed } from "./printGate";

const views = {
  "waiting": {
    "now": 1796970289811,
    "plate": {
      "state": "not-empty"
    },
    "lastPrint": {
      "name": "Hex domes P29.goo",
      "startedAt": 1796945089801,
      "endedAt": 1796945089801,
      "outcome": "failed",
      "boundary": 1796945089801
    },
    "approvals": [
      {
        "id": 1,
        "sha256": "abc",
        "name": "Pucker v9.goo",
        "path": "/local/Pucker v9.goo",
        "at": 1796970289810,
        "deviceId": 1,
        "by": "Owner's iPhone",
        "source": "app",
        "note": "",
        "detail": "",
        "withdrawnAt": null,
        "valid": true
      }
    ],
    "waiting": {
      "id": 1,
      "sha256": "abc",
      "name": "Pucker v9.goo",
      "path": "/local/Pucker v9.goo",
      "at": 1796970289810,
      "deviceId": 1,
      "by": "Owner's iPhone",
      "source": "app",
      "note": "",
      "detail": "",
      "withdrawnAt": null,
      "valid": true
    },
    "owners": [
      {
        "name": "Owner's iPhone",
        "enrolledAt": 1796970289800
      }
    ],
    "historyRead": false
  },
  "ready": {
    "now": 1796970289811,
    "plate": {
      "state": "empty",
      "markedAt": 1796970289811,
      "markedBy": "Owner's iPhone",
      "kind": "printer-ready"
    },
    "lastPrint": {
      "name": "Hex domes P29.goo",
      "startedAt": 1796945089801,
      "endedAt": 1796945089801,
      "outcome": "failed",
      "boundary": 1796945089801
    },
    "approvals": [
      {
        "id": 1,
        "sha256": "abc",
        "name": "Pucker v9.goo",
        "path": "/local/Pucker v9.goo",
        "at": 1796970289810,
        "deviceId": 1,
        "by": "Owner's iPhone",
        "source": "app",
        "note": "",
        "detail": "",
        "withdrawnAt": null,
        "valid": true
      }
    ],
    "ready": {
      "id": 1,
      "sha256": "abc",
      "name": "Pucker v9.goo",
      "path": "/local/Pucker v9.goo",
      "at": 1796970289810,
      "deviceId": 1,
      "by": "Owner's iPhone",
      "source": "app",
      "note": "",
      "detail": "",
      "withdrawnAt": null,
      "valid": true
    },
    "owners": [
      {
        "name": "Owner's iPhone",
        "enrolledAt": 1796970289800
      }
    ],
    "historyRead": false
  },
  "inUse": {
    "now": 1796970289811,
    "plate": {
      "state": "in-use"
    },
    "printing": {
      "name": "Pucker v9.goo",
      "taskId": "t2",
      "status": "Exposing",
      "layer": 3,
      "totalLayers": 900
    },
    "lastPrint": {
      "name": "Hex domes P29.goo",
      "startedAt": 1796945089801,
      "endedAt": 1796945089801,
      "outcome": "failed",
      "boundary": 1796945089801
    },
    "approvals": [
      {
        "id": 1,
        "sha256": "abc",
        "name": "Pucker v9.goo",
        "path": "/local/Pucker v9.goo",
        "at": 1796970289810,
        "deviceId": 1,
        "by": "Owner's iPhone",
        "source": "app",
        "note": "",
        "detail": "",
        "withdrawnAt": null,
        "valid": true
      }
    ],
    "waiting": {
      "id": 1,
      "sha256": "abc",
      "name": "Pucker v9.goo",
      "path": "/local/Pucker v9.goo",
      "at": 1796970289810,
      "deviceId": 1,
      "by": "Owner's iPhone",
      "source": "app",
      "note": "",
      "detail": "",
      "withdrawnAt": null,
      "valid": true
    },
    "owners": [
      {
        "name": "Owner's iPhone",
        "enrolledAt": 1796970289800
      }
    ],
    "historyRead": false
  }
};

const decode = Schema.decodeUnknownSync(GateView);

describe("print gate view", () => {
  it("decodes the relay's views", () => {
    const waiting = decode(views.waiting);
    expect(waiting.plate.state).toBe("not-empty");
    expect(waiting.waiting?.name).toBe("Pucker v9.goo");
    expect(lastPrintFailed(waiting)).toBe(true);
    const ready = decode(views.ready);
    expect(ready.plate).toEqual({ state: "empty", markedAt: ready.plate.markedAt, markedBy: "Owner's iPhone", kind: "printer-ready" });
    expect(ready.ready?.name).toBe("Pucker v9.goo");
    const inUse = decode(views.inUse);
    expect(inUse.plate.state).toBe("in-use");
    expect(inUse.printing).toEqual({ name: "Pucker v9.goo", layer: 3, totalLayers: 900 });
  });

  it("says when the relay has no print gate", () => {
    expect(gateProblemOf("This relay has no Resin catalog yet (HTTP 404). It needs a relay update.")).toBe(GATE_NOT_DEPLOYED);
    expect(gateProblemOf("The relay answered HTTP 500")).toBe("The app cannot read the print gate: The relay answered HTTP 500");
  });

  it("says how long ago a print ended", () => {
    expect(agoOf(0, 7 * 3_600_000)).toBe("7 h ago");
    expect(agoOf(0, 12 * 60_000)).toBe("12 min ago");
    expect(agoOf(0, 20_000)).toBe("just now");
    expect(agoOf(0, 3 * 86_400_000)).toBe("3 d ago");
  });
});
