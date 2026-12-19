// The types of lesson at a course centre (work item #27,
// board/designs/lesson-types.md), run against the built package.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { LESSON_TYPE_NAMES, lessonTypeNameToKeep, sameLessonTypeName } from '../dist/index.mjs';

const typed = (name) => ({ code: null, name });
const exam = { code: 'exam', name: null };
const lesson = { code: 'lesson', name: null };

test('a type never renamed goes by its name in all three languages', () => {
  for (const name of ['Imtihon', 'Экзамен', 'Exam']) {
    assert.equal(sameLessonTypeName(exam, typed(name)), true, name);
    assert.equal(sameLessonTypeName(typed(name), exam), true, name);
    assert.equal(sameLessonTypeName(lesson, typed(name)), false, name);
  }
  for (const name of ['Dars', 'Занятие', 'Lesson']) assert.equal(sameLessonTypeName(lesson, typed(name)), true, name);
  assert.equal(sameLessonTypeName(lesson, exam), false);
});

test('names are compared without case, Cyrillic too', () => {
  for (const name of ['IMTIHON', 'imtihon', 'ЭКЗАМЕН', 'экзамен', 'eXAM']) {
    assert.equal(sameLessonTypeName(exam, typed(name)), true, name);
  }
  assert.equal(sameLessonTypeName(typed('Контрольная'), typed('КОНТРОЛЬНАЯ')), true);
  assert.equal(sameLessonTypeName(typed('O‘yin dars'), typed('o‘YIN DARS')), true);
  assert.equal(sameLessonTypeName(typed('Nazorat'), typed('Nazorat ishi')), false);
});

test('a renamed type goes by its new name alone, so its old names are free', () => {
  const renamed = { code: 'exam', name: 'Yakuniy' };
  assert.equal(sameLessonTypeName(renamed, typed('yakuniy')), true);
  for (const name of Object.values(LESSON_TYPE_NAMES.exam)) assert.equal(sameLessonTypeName(renamed, typed(name)), false, name);
});

test('typing one of its own names keeps a type translated, or makes it translated again', () => {
  for (const name of ['Imtihon', 'Экзамен', 'Exam']) assert.equal(lessonTypeNameToKeep('exam', name), null, name);
  assert.equal(lessonTypeNameToKeep('lesson', 'Dars'), null);
});

test('any other name is kept as typed', () => {
  assert.equal(lessonTypeNameToKeep('exam', 'Yakuniy'), 'Yakuniy');
  assert.equal(lessonTypeNameToKeep('exam', 'IMTIHON'), 'IMTIHON'); // their spelling, so it is a new name
  assert.equal(lessonTypeNameToKeep('lesson', 'Imtihon'), 'Imtihon');
  assert.equal(lessonTypeNameToKeep(null, 'Imtihon'), 'Imtihon');
});
