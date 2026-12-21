export interface SaveGroupModel {
  id?: number;
  name: string;
  description?: string;
}

export interface CreateGroupRequestModel {
  name: string;
  description?: string;
  memberIds: number[];
}

export interface UpdateGroupRequestModel {
  id: number;
  name: string;
  description?: string;
}
