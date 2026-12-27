import { clampGoal, GOALS, GOAL_STEPS } from '../goals';
import { GOAL_LIMITS } from '../../band/protocol/goals';

describe('daily goals (D-089)', () => {
  it('keeps values inside the range and on the step', () => {
    expect(clampGoal('steps', 10_240)).toBe(10_000);
    expect(clampGoal('steps', 10_300)).toBe(10_500);
    expect(clampGoal('steps', 200)).toBe(1000);
    expect(clampGoal('steps', 99_999)).toBe(50_000);
    expect(clampGoal('activeMinutes', 12)).toBe(30);
    expect(clampGoal('sleepMinutes', 7 * 60 + 20)).toBe(7 * 60 + 30);
    expect(clampGoal('steps', Number.NaN)).toBe(GOALS.steps);
  });

  it('never allows a step or active-minute goal the band would refuse', () => {
    expect(GOAL_STEPS.steps.min).toBeGreaterThanOrEqual(GOAL_LIMITS.steps[0]);
    expect(GOAL_STEPS.steps.max).toBeLessThanOrEqual(GOAL_LIMITS.steps[1]);
    expect(GOAL_STEPS.activeMinutes.min).toBeGreaterThanOrEqual(GOAL_LIMITS.activeMinutes[0]);
    expect(GOAL_STEPS.activeMinutes.max).toBeLessThanOrEqual(GOAL_LIMITS.activeMinutes[1]);
  });
});
