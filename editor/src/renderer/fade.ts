// The quick fade that covers a change of look: the page fades out, the change is made while it cannot be
// seen, and the page fades back in. Used when the Markdown switches between rendered and source, so the
// text does not snap. With `prefers-reduced-motion` (or no Web Animations) the change is made at once.

export const FADE_OUT_MS = 70;
export const FADE_IN_MS = 120;

/** What a fade needs of an element: Web Animations. */
export interface Fadeable {
  animate(keyframes: Keyframe[], options: KeyframeAnimationOptions): FadeAnimation;
}

export interface FadeAnimation {
  onfinish: ((this: never, ev: never) => unknown) | null;
  cancel(): void;
}

interface State {
  /** The animation under way, and which half of the fade it is. */
  running?: { anim: FadeAnimation; half: "out" | "in" };
  /** The change to make when the fade-out ends: the latest one asked for. */
  pending?: () => void;
}

const states = new WeakMap<object, State>();

export function prefersReducedMotion(): boolean {
  try {
    return matchMedia("(prefers-reduced-motion: reduce)").matches;
  } catch {
    return true;
  }
}

function opacityOf(target: Fadeable): number {
  try {
    const n = Number(getComputedStyle(target as unknown as Element).opacity);
    return Number.isFinite(n) ? n : 1;
  } catch {
    return 1;
  }
}

/**
 * Runs `change` out of sight: `target` fades out, `change` runs, `target` fades in. Asking again while a
 * fade-out is under way only replaces the change to make (it runs once, at the bottom of the fade); asking
 * while the fade-in is under way turns it round from where it is. Without motion, `change` runs now.
 */
export function fadeSwap(target: Fadeable, change: () => void, motion = !prefersReducedMotion() && typeof (target as { animate?: unknown }).animate === "function"): void {
  if (!motion) {
    change();
    return;
  }
  let state = states.get(target);
  if (!state) states.set(target, (state = {}));
  state.pending = change;
  if (state.running?.half === "out") return;
  const from = state.running ? opacityOf(target) : 1;
  state.running?.anim.cancel();
  const out = target.animate([{ opacity: from }, { opacity: 0 }], { duration: FADE_OUT_MS, easing: "ease-in" });
  const st = state;
  st.running = { anim: out, half: "out" };
  out.onfinish = () => {
    const run = st.pending;
    st.pending = undefined;
    run?.();
    const back = target.animate([{ opacity: 0 }, { opacity: 1 }], { duration: FADE_IN_MS, easing: "ease-out" });
    st.running = { anim: back, half: "in" };
    back.onfinish = () => {
      st.running = undefined;
    };
  };
}
