import { describe, expect, it } from 'vitest';
// @ts-expect-error Browser ES module.
import { ORB_STATES, orbTarget, orbInterpolate } from '../public/orb-state.js';

describe('voice orb visual targets', () => {
  it('has distinct states and an idle fallback', () => {
    expect(new Set(Object.values(ORB_STATES).map((state) => JSON.stringify(state))).size).toBe(10);
    expect(orbTarget('unknown')).toBe(ORB_STATES.uyku);
    expect(orbTarget('constructor')).toBe(ORB_STATES.uyku);
  });
  it('interpolates without overshoot and converges', () => {
    const idle = orbTarget('uyku');
    const thinking = orbTarget('dusunuyor');
    expect(orbInterpolate(idle, thinking, 0)).toEqual(idle);
    const next = orbInterpolate(idle, thinking, .05);
    expect(next.speed).toBeGreaterThan(idle.speed);
    expect(next.speed).toBeLessThan(thinking.speed);
    expect(orbInterpolate(next, thinking, 3).speed).toBeCloseTo(thinking.speed);
  });
});
