import { ConflictException, Injectable } from '@nestjs/common';
import { CrudService } from '../../common/services/crud.service';
import { TenantRepositoryFactory } from '../../common/tenant/tenant.repository';
import { Office, Room } from '../../database/entities';
import { msg } from '../../common/i18n';

@Injectable()
export class OfficesService extends CrudService<Office> {
  private readonly rooms;

  constructor(repos: TenantRepositoryFactory) {
    super(repos, Office, 'notFound.office', ['name', 'address', 'phone'], ['name', 'createdAt'], {
      column: 'name',
      dir: 'ASC',
    });
    this.rooms = repos.forEntity(Room);
  }

  /**
   * A branch with rooms can't go (the foreign key is RESTRICT, so a room
   * always has a place). Say so, rather than the database's generic sentence.
   */
  override async remove(id: string): Promise<Office> {
    await this.findOne(id);
    const count = await this.rooms.count({ where: { officeId: id } });
    if (count > 0) throw new ConflictException(msg('office.hasRooms', { count }));
    return super.remove(id);
  }
}
