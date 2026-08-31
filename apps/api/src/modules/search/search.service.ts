import { Injectable } from '@nestjs/common';
import { escapeLike } from '../../common/dto/pagination.dto';
import { TenantRepositoryFactory } from '../../common/tenant/tenant.repository';
import { Course, Student, Teacher } from '../../database/entities';

export interface SearchHit {
  kind: 'student' | 'teacher' | 'course';
  id: string;
  title: string;
  subtitle: string | null;
}

/**
 * Global search across students, teachers and groups.
 *
 * Parameterised ILIKE over the trigram indexes. The pre-rewrite version
 * interpolated the raw term into PostgREST filter syntax, so a comma or a
 * parenthesis rewrote the query — this takes the term as a bound parameter and
 * escapes `%` and `_` inside it, which are wildcards even in a bound value.
 */
@Injectable()
export class SearchService {
  private readonly students;
  private readonly teachers;
  private readonly courses;

  constructor(repos: TenantRepositoryFactory) {
    this.students = repos.forEntity(Student);
    this.teachers = repos.forEntity(Teacher);
    this.courses = repos.forEntity(Course);
  }

  async search(term: string, limit = 5): Promise<SearchHit[]> {
    const trimmed = term.trim();
    if (trimmed.length < 2) return [];
    const pattern = `%${escapeLike(trimmed)}%`;

    const [students, teachers, courses] = await Promise.all([
      this.students
        .createQueryBuilder('s')
        .andWhere(
          "(s.first_name ILIKE :p OR s.last_name ILIKE :p OR s.phone ILIKE :p OR (s.first_name || ' ' || s.last_name) ILIKE :p)",
          { p: pattern },
        )
        .orderBy('s.first_name', 'ASC')
        .limit(limit)
        .getMany(),
      this.teachers
        .createQueryBuilder('t')
        .andWhere(
          "(t.first_name ILIKE :p OR t.last_name ILIKE :p OR t.phone ILIKE :p OR (t.first_name || ' ' || t.last_name) ILIKE :p)",
          { p: pattern },
        )
        .orderBy('t.first_name', 'ASC')
        .limit(limit)
        .getMany(),
      this.courses
        .createQueryBuilder('c')
        .andWhere('(c.name ILIKE :p OR c.subject ILIKE :p)', { p: pattern })
        .orderBy('c.name', 'ASC')
        .limit(limit)
        .getMany(),
    ]);

    return [
      ...students.map((s): SearchHit => ({
        kind: 'student',
        id: s.id,
        title: `${s.firstName} ${s.lastName}`,
        subtitle: s.phone,
      })),
      ...teachers.map((t): SearchHit => ({
        kind: 'teacher',
        id: t.id,
        title: `${t.firstName} ${t.lastName}`,
        subtitle: t.phone,
      })),
      ...courses.map((c): SearchHit => ({
        kind: 'course',
        id: c.id,
        title: c.name,
        subtitle: c.subject,
      })),
    ];
  }
}
