/**
 * Ordered migration registry.
 *
 * Explicit, like the entity list, so the TypeORM CLI and the compiled runtime
 * load exactly the same set in exactly the same order.
 */
import { Extensions1787900000000 } from './1787900000000-Extensions';
import { InitialSchema1787905432009 } from './1787905432009-InitialSchema';
import { Constraints1787905500000 } from './1787905500000-Constraints';
import { Language1789000000000 } from './1789000000000-Language';
import { School1789100000000 } from './1789100000000-School';
import { SchoolAttendance1789200000000 } from './1789200000000-SchoolAttendance';
import { RoomsCameras1789300000000 } from './1789300000000-RoomsCameras';
import { RoomOfficeRequired1789400000000 } from './1789400000000-RoomOfficeRequired';
import { Tasks1789500000000 } from './1789500000000-Tasks';
import { LeadsCrm1789600000000 } from './1789600000000-LeadsCrm';
import { TelegramLeadsChat1789700000000 } from './1789700000000-TelegramLeadsChat';
import { Roles1789800000000 } from './1789800000000-Roles';
import { Theme1789900000000 } from './1789900000000-Theme';
import { Contracts1790000000000 } from './1790000000000-Contracts';
import { ReadyContracts1790100000000 } from './1790100000000-ReadyContracts';
import { OrganizationLogo1790200000000 } from './1790200000000-OrganizationLogo';
import { LeadOrganization1790300000000 } from './1790300000000-LeadOrganization';
import { CourseSchedules1790400000000 } from './1790400000000-CourseSchedules';
import { SchoolWeeklyLists1790500000000 } from './1790500000000-SchoolWeeklyLists';
import { ClassGroupLink1790600000000 } from './1790600000000-ClassGroupLink';
import { SchoolGroupsFollowYear1790700000000 } from './1790700000000-SchoolGroupsFollowYear';
import { CentreBilling1790800000000 } from './1790800000000-CentreBilling';
import { CentreBillingSetting1790900000000 } from './1790900000000-CentreBillingSetting';
import { CentreGroupsFollowSchedules1791000000000 } from './1791000000000-CentreGroupsFollowSchedules';
import { TelegramBots1791100000000 } from './1791100000000-TelegramBots';
import { DebtorsBotDirector1791200000000 } from './1791200000000-DebtorsBotDirector';
import { TeacherSalaries1791300000000 } from './1791300000000-TeacherSalaries';
import { TelegramMiniApp1791400000000 } from './1791400000000-TelegramMiniApp';
import { AttendanceDiscipline1791500000000 } from './1791500000000-AttendanceDiscipline';
import { TelegramBotFunctions1791600000000 } from './1791600000000-TelegramBotFunctions';
import { SalaryAdjustments1791700000000 } from './1791700000000-SalaryAdjustments';
import { PaymentStops1791800000000 } from './1791800000000-PaymentStops';
import { MoveStudent1791900000000 } from './1791900000000-MoveStudent';
import { LessonGrading1792000000000 } from './1792000000000-LessonGrading';
import { LessonTypes1792100000000 } from './1792100000000-LessonTypes';
import { ExpenseOffice1792200000000 } from './1792200000000-ExpenseOffice';

export const migrations = [
  Extensions1787900000000,
  InitialSchema1787905432009,
  Constraints1787905500000,
  Language1789000000000,
  School1789100000000,
  SchoolAttendance1789200000000,
  RoomsCameras1789300000000,
  RoomOfficeRequired1789400000000,
  Tasks1789500000000,
  LeadsCrm1789600000000,
  TelegramLeadsChat1789700000000,
  Roles1789800000000,
  Theme1789900000000,
  Contracts1790000000000,
  ReadyContracts1790100000000,
  OrganizationLogo1790200000000,
  LeadOrganization1790300000000,
  CourseSchedules1790400000000,
  SchoolWeeklyLists1790500000000,
  ClassGroupLink1790600000000,
  SchoolGroupsFollowYear1790700000000,
  CentreBilling1790800000000,
  CentreBillingSetting1790900000000,
  CentreGroupsFollowSchedules1791000000000,
  TelegramBots1791100000000,
  DebtorsBotDirector1791200000000,
  TeacherSalaries1791300000000,
  TelegramMiniApp1791400000000,
  AttendanceDiscipline1791500000000,
  TelegramBotFunctions1791600000000,
  SalaryAdjustments1791700000000,
  PaymentStops1791800000000,
  MoveStudent1791900000000,
  LessonGrading1792000000000,
  LessonTypes1792100000000,
  ExpenseOffice1792200000000,
];
