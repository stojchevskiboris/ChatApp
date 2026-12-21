import { UserViewModel } from './user-view-model';
import { GroupUserViewModel } from './group-user-view-model';

export class GroupViewModel {
  id: number = 0;
  name: string = '';
  description?: string | null = null;
  createdByUser: UserViewModel | null = null;
  profilePicture?: string | null = null;
  groupUsersId: number[] = [];
  members: GroupUserViewModel[] = [];
  memberCount: number = 0;
  currentUserRole?: number | null = null;
  createdAt: string = '';
  modifiedAt: string = '';
}
