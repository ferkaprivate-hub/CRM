// Grading students while taking attendance (work item #26,
// board/designs/lesson-grading.md), run against the built package.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  canBeGraded,
  convertGrade,
  gradeAs,
  gradeLimit,
  isCategoryPoints,
  isGrade,
  MAX_CATEGORY_POINTS,
} from '../dist/index.mjs';

test('a category is worth a whole number of points from 1 to 1000', () => {
  for (const ok of [1, 5, 20, 999, 1000]) assert.equal(isCategoryPoints(ok), true, String(ok));
  for (const bad of [0, -1, 1001, 2.5, NaN, Infinity, '20', null, undefined, [20]]) {
    assert.equal(isCategoryPoints(bad), false, String(bad));
  }
  assert.equal(MAX_CATEGORY_POINTS, 1000);
});

test('the limit is the category’s points, or 100 in percent whatever it is worth', () => {
  assert.equal(gradeLimit('points', 20), 20);
  assert.equal(gradeLimit('points', 1000), 1000);
  assert.equal(gradeLimit('percent', 20), 100);
  assert.equal(gradeLimit('percent', 1000), 100);
});

test('a grade is a whole number from 0 to the limit', () => {
  for (const ok of [0, 1, 19, 20]) assert.equal(isGrade(ok, 20), true, String(ok));
  for (const bad of [-1, 21, 18.5, NaN, Infinity, '18', '', null, undefined, true, [18]]) {
    assert.equal(isGrade(bad, 20), false, String(bad));
  }
  assert.equal(isGrade(100, gradeLimit('percent', 20)), true);
  assert.equal(isGrade(101, gradeLimit('percent', 1000)), false);
});

test('came and late can be graded; absent, excused and unmarked cannot', () => {
  assert.equal(canBeGraded('present'), true);
  assert.equal(canBeGraded('late'), true);
  for (const status of ['absent', 'excused', null, undefined, '']) assert.equal(canBeGraded(status), false, String(status));
});

test('switching the type converts, to the nearest whole number', () => {
  assert.equal(convertGrade(18, 'points', 'percent', 20), 90);
  assert.equal(convertGrade(90, 'percent', 'points', 20), 18);
  assert.equal(convertGrade(1, 'points', 'percent', 8), 13); // 12.5 goes up
  assert.equal(convertGrade(1, 'points', 'percent', 3), 33);
  assert.equal(convertGrade(2, 'points', 'percent', 3), 67);
  assert.equal(convertGrade(50, 'percent', 'points', 5), 3); // 2.5 goes up
  assert.equal(convertGrade(18, 'points', 'points', 20), 18);
  assert.equal(convertGrade(88, 'percent', 'percent', 20), 88);
});

test('0 stays 0, full marks stay full marks, and a grade within the limit converts to one within it', () => {
  for (let max = 1; max <= MAX_CATEGORY_POINTS; max++) {
    assert.equal(convertGrade(0, 'points', 'percent', max), 0);
    assert.equal(convertGrade(max, 'points', 'percent', max), 100);
    assert.equal(convertGrade(0, 'percent', 'points', max), 0);
    assert.equal(convertGrade(100, 'percent', 'points', max), max);
    for (let value = 0; value <= max; value += Math.max(1, Math.floor(max / 40))) {
      const percent = convertGrade(value, 'points', 'percent', max);
      assert.ok(isGrade(percent, 100), `${value} of ${max} became ${percent}%`);
    }
    for (let value = 0; value <= 100; value += 7) {
      const points = convertGrade(value, 'percent', 'points', max);
      assert.ok(isGrade(points, max), `${value}% of ${max} became ${points}`);
    }
  }
});

test('switching there and back gives the typed number, also where rounding would drift', () => {
  // Converting the converted number drifts: this is why what was typed is kept.
  assert.equal(convertGrade(333, 'points', 'percent', 500), 67);
  assert.equal(convertGrade(67, 'percent', 'points', 500), 335);

  const typed = { value: 333, unit: 'points' };
  assert.equal(gradeAs(typed, 'percent', 500), 67);
  assert.equal(gradeAs(typed, 'points', 500), 333);

  const inPercent = { value: 33, unit: 'percent' };
  assert.equal(gradeAs(inPercent, 'points', 5), 2);
  assert.equal(gradeAs(inPercent, 'percent', 5), 33);
});

test('a number over the limit is still over it after switching', () => {
  const typed = { value: 25, unit: 'points' };
  assert.equal(gradeAs(typed, 'percent', 20), 125);
  assert.equal(isGrade(gradeAs(typed, 'percent', 20), 100), false);
  assert.equal(gradeAs(typed, 'points', 20), 25);
});
