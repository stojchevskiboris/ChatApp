export enum GroupRoleEnum {
  Member = 0,
  Admin = 1,
  Owner = 2,
}

export function getGroupRoleLabel(role: number | null | undefined): string {
  switch (role) {
    case GroupRoleEnum.Owner:
      return 'Owner';
    case GroupRoleEnum.Admin:
      return 'Admin';
    default:
      return 'Member';
  }
}
