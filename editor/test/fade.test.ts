// The fade that covers the switch between rendered and source: the change happens out of sight, the latest
// request wins, and nothing animates when motion is off.

import fc from "fast-check";
import { describe, expect, it } from "vitest";

import { fadeSwap, type FadeAnimation, type Fadeable } from "../src/renderer/fade";

class Target implements Fadeable {
  running: (FadeAnimation & { cancelled: boolean }) | undefined;
  started = 0;
  animate(): FadeAnimation {
    this.started++;
    const anim = { onfinish: null as FadeAnimation["onfinish"], cancelled: false, cancel: () => void (anim.cancelled = true) };
    this.running = anim;
    return anim;
  }
  /** Lets the animation under way end, as the browser would. */
  finish(): boolean {
    const a = this.running;
    this.running = undefined;
    if (!a || a.cancelled) return false;
    (a.onfinish as (() => void) | null)?.();
    return true;
  }
}

type Op = { call: number } | "finish";

describe("fadeSwap", () => {
  it("changes at once, and animates nothing, without motion", () => {
    const t = new Target();
    const seen: number[] = [];
    fadeSwap(t, () => seen.push(1), false);
    fadeSwap(t, () => seen.push(2), false);
    expect(seen).toEqual([1, 2]);
    expect(t.started).toBe(0);
  });

  it("never changes anything while asked, only when a fade-out ends, and the last request is the last change", () => {
    fc.assert(
      fc.property(fc.array(fc.oneof(fc.record({ call: fc.nat(99) }), fc.constant("finish" as const)), { maxLength: 30 }), (ops: Op[]) => {
        const t = new Target();
        const changes: number[] = [];
        let asked: number | undefined;
        let inCall = false;
        for (const op of ops) {
          if (op === "finish") {
            t.finish();
            continue;
          }
          asked = op.call;
          inCall = true;
          fadeSwap(t, () => {
            expect(inCall, "a change made while the request was being made").toBe(false);
            changes.push(op.call);
          }, true);
          inCall = false;
        }
        while (t.finish()) {
          // let every fade end
        }
        if (asked === undefined) {
          expect(changes).toEqual([]);
          return;
        }
        expect(changes.at(-1)).toBe(asked);
        // One change per fade at most: never more changes than requests.
        expect(changes.length).toBeLessThanOrEqual(ops.filter((o) => o !== "finish").length);
        expect(t.running).toBeUndefined();
      }),
    );
  });
});
