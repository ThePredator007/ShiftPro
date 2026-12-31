import { describe, expect, it } from 'vitest';
import {
  DEFAULT_AUTO_GENERATE_OPTIONS,
  generateWeeklyRota,
} from '../autoGenerator';
import { createDemoStoreData } from '../../data/seed';
import { validateShiftPlacement } from '../conflicts';

describe('Auto-Generate Rota Engine', () => {
  const monday = '2026-12-07';

  it('generates a conflict-free weekly rota that resolves all coverage rules', () => {
    const data = createDemoStoreData(monday);
    const emptyWeekData = { ...data, shifts: [] };

    const result = generateWeeklyRota(monday, emptyWeekData, {
      ...DEFAULT_AUTO_GENERATE_OPTIONS,
      mode: 'replace_week',
    });

    expect(result.shiftsToCreate.length).toBeGreaterThan(10);
    expect(result.violationsAfter).toBe(0);

    const placed: typeof data.shifts = [];
    for (let i = 0; i < result.shiftsToCreate.length; i++) {
      const candidate = result.shiftsToCreate[i];
      const check = validateShiftPlacement(candidate, {
        operatingHours: data.operatingHours,
        unavailability: data.unavailability,
        shifts: placed,
      });
      expect(check.valid).toBe(true);
      placed.push({ ...candidate, id: `gen-${i}` });
    }

    for (const row of result.employeeBreakdown) {
      expect(row.afterMinutes).toBeLessThanOrEqual(row.contractedMinutes);
      expect(row.daysScheduled).toBeLessThanOrEqual(5);
    }
  });

  it('fills remaining gaps without deleting existing shifts in fill_gaps mode', () => {
    const data = createDemoStoreData(monday);
    const result = generateWeeklyRota(monday, data, {
      ...DEFAULT_AUTO_GENERATE_OPTIONS,
      mode: 'fill_gaps',
      fillContractedHours: false,
    });

    expect(result.violationsBefore).toBeGreaterThan(0);
    expect(result.violationsAfter).toBe(0);
    expect(result.shiftsToCreate.length).toBeGreaterThan(0);
  });

  it('respects a 150h weekly total hours budget when achievable', () => {
    const data = createDemoStoreData(monday);
    const emptyWeekData = { ...data, shifts: [] };

    const result = generateWeeklyRota(monday, emptyWeekData, {
      ...DEFAULT_AUTO_GENERATE_OPTIONS,
      mode: 'replace_week',
      maxWeeklyTotalHours: 150,
    });

    expect(result.violationsAfter).toBe(0);
    expect(result.exceedsBudget).toBe(false);
    expect(result.totalScheduledMinutes).toBeLessThanOrEqual(150 * 60);
  });

  it('exceeds an impossible tight budget (80h) to meet coverage rules and flags exceedsBudget', () => {
    const data = createDemoStoreData(monday);
    const emptyWeekData = { ...data, shifts: [] };

    const result = generateWeeklyRota(monday, emptyWeekData, {
      ...DEFAULT_AUTO_GENERATE_OPTIONS,
      mode: 'replace_week',
      maxWeeklyTotalHours: 80,
    });

    expect(result.violationsAfter).toBe(0);
    expect(result.exceedsBudget).toBe(true);
    expect(result.totalScheduledMinutes).toBeGreaterThan(80 * 60);
    expect(result.warnings.some((w) => w.includes('exceed your 80h weekly budget'))).toBe(true);
  });
});
