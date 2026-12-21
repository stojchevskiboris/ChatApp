export class GroupUserViewModel {
  id: number = 0;
  groupId: number = 0;
  userId: number = 0;
  role: number = 0;
  roleName: string = 'Member';
  username: string = '';
  firstName: string = '';
  lastName: string = '';
  profilePicture?: string | null = null;
  lastActive: string = '';
  createdAt: string = '';
  modifiedAt: string = '';
}
