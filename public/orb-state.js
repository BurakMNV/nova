/** Visual targets for Nova's actual voice/session states.
 * RGB tint, halo strength, orbital speed and contour ripple.
 */
const state = (color, glow, speed, ripple) => Object.freeze({ color: Object.freeze(color), glow, speed, ripple });
export const ORB_STATES = Object.freeze({
  kapali: state([.32, .42, .55], .12, .2, 0),
  uyku: state([.42, .78, 1], .32, .45, .12),
  baglaniyor: state([.98, .74, .34], .68, 1.15, .35),
  dinliyor: state([.28, .90, 1], .72, .85, .32),
  dusunuyor: state([.64, .48, 1], .78, 1.65, .58),
  calisiyor: state([1, .62, .25], .94, 1.9, .78),
  konusuyor: state([.40, .83, 1], .88, 1.1, .55),
  iletti: state([.32, 1, .72], .83, 1.05, .42),
  durduruldu: state([.94, .70, .36], .48, .35, .10),
  hata: state([1, .34, .38], .82, .35, .42),
});
export function orbTarget(value) {
  return Object.hasOwn(ORB_STATES, value) ? ORB_STATES[value] : ORB_STATES.uyku;
}
export function orbInterpolate(current, target, seconds) {
  const blend = 1 - Math.exp(-Math.max(0, seconds) * 7);
  const lerp = (a, b) => a + (b - a) * blend;
  return {
    color: current.color.map((c, i) => lerp(c, target.color[i])),
    glow: lerp(current.glow, target.glow),
    speed: lerp(current.speed, target.speed),
    ripple: lerp(current.ripple, target.ripple),
  };
}
