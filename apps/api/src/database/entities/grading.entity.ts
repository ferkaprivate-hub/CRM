import { Column, Entity, JoinColumn, ManyToOne, OneToMany } from 'typeorm';
import type { GradeType } from '@edu/contracts';
import { TimestampedOrgOwnedEntity } from './base.entity';
import { CourseLesson } from './course-lesson.entity';
import { Student } from './student.entity';

/**
 * Grading students while taking attendance — course centres only (see
 * "Grading on a lesson" in CLAUDE.md). A private school's marks are `grades`.
 */

/**
 * One row of Settings → Grading categories. Deleting one sets `archivedAt`: it
 * leaves Settings and the + menu, and the lessons graded by it keep pointing at it.
 */
@Entity('grading_categories')
export class GradingCategory extends TimestampedOrgOwnedEntity {
  @Column({ type: 'varchar', length: 100 })
  name: string;

  /** The highest grade in points, 1 to 1000. In percent it is always 100. */
  @Column({ type: 'int' })
  maxPoints: number;

  @Column({ type: 'timestamptz', nullable: true })
  archivedAt: Date | null;
}

/**
 * A category on one lesson. `name` and `maxPoints` are copied when it is put
 * on, so a lesson keeps what it was graded with however the category changes
 * afterwards. `maxPoints` is kept in percent too, so the type can be switched back.
 */
@Entity('course_lesson_categories')
export class CourseLessonCategory extends TimestampedOrgOwnedEntity {
  @Column({ type: 'uuid' })
  lessonId: string;

  @ManyToOne(() => CourseLesson, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'lesson_id' })
  lesson: CourseLesson;

  @Column({ type: 'uuid' })
  categoryId: string;

  @ManyToOne(() => GradingCategory, { onDelete: 'NO ACTION' })
  @JoinColumn({ name: 'category_id' })
  category: GradingCategory;

  @Column({ type: 'varchar', length: 100 })
  name: string;

  @Column({ type: 'varchar', length: 10 })
  type: GradeType;

  @Column({ type: 'int' })
  maxPoints: number;

  /** The order the columns were put on the lesson. */
  @Column({ type: 'int' })
  position: number;

  @OneToMany('CourseLessonGrade', (grade: CourseLessonGrade) => grade.lessonCategory)
  grades: CourseLessonGrade[];
}

/** One student's grade in one category of one lesson. Not graded is no row, never a 0. */
@Entity('course_lesson_grades')
export class CourseLessonGrade extends TimestampedOrgOwnedEntity {
  @Column({ type: 'uuid' })
  lessonCategoryId: string;

  @ManyToOne(() => CourseLessonCategory, (category) => category.grades, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'lesson_category_id' })
  lessonCategory: CourseLessonCategory;

  @Column({ type: 'uuid' })
  studentId: string;

  @ManyToOne(() => Student, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'student_id' })
  student: Student;

  /** In the category's `type` on that lesson: points, or percent. */
  @Column({ type: 'int' })
  value: number;
}
