import { Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { DataService } from './data.service';
import { GroupViewModel } from '../models/group-view-model';
import { CreateGroupRequestModel, UpdateGroupRequestModel } from '../models/save-group-model';

@Injectable({
  providedIn: 'root'
})
export class GroupService {
  private readonly baseUrl = '/Groups';

  constructor(private dataService: DataService) { }

  getMyGroups(): Observable<GroupViewModel[]> {
    return this.dataService.get<GroupViewModel[]>(`${this.baseUrl}/GetMyGroups`);
  }

  getGroupDetails(groupId: number): Observable<GroupViewModel> {
    return this.dataService.post<GroupViewModel>(`${this.baseUrl}/GetGroupDetails`, { Id: groupId });
  }

  createGroup(model: CreateGroupRequestModel): Observable<GroupViewModel> {
    return this.dataService.post<GroupViewModel>(`${this.baseUrl}/CreateNewGroup`, model);
  }

  updateGroupDetails(model: UpdateGroupRequestModel): Observable<GroupViewModel> {
    return this.dataService.post<GroupViewModel>(`${this.baseUrl}/UpdateGroupDetails`, model);
  }

  uploadGroupPicture(groupId: number, formData: FormData): Observable<{ url: string }> {
    return this.dataService.post<{ url: string }>(`${this.baseUrl}/UploadGroupPicture?groupId=${groupId}`, formData);
  }

  removeGroupPicture(groupId: number): Observable<boolean> {
    return this.dataService.post<boolean>(`${this.baseUrl}/RemoveGroupPicture`, { Id: groupId });
  }

  addMembers(groupId: number, userIds: number[]): Observable<GroupViewModel> {
    return this.dataService.post<GroupViewModel>(`${this.baseUrl}/AddMembers`, { groupId, userIds });
  }

  removeMember(groupId: number, userId: number): Observable<GroupViewModel> {
    return this.dataService.post<GroupViewModel>(`${this.baseUrl}/RemoveMember`, { groupId, userId });
  }

  updateMemberRole(groupId: number, userId: number, role: number): Observable<GroupViewModel> {
    return this.dataService.post<GroupViewModel>(`${this.baseUrl}/UpdateMemberRole`, { groupId, userId, role });
  }

  leaveGroup(groupId: number): Observable<boolean> {
    return this.dataService.post<boolean>(`${this.baseUrl}/LeaveGroup`, { Id: groupId });
  }

  deleteGroup(groupId: number): Observable<boolean> {
    return this.dataService.post<boolean>(`${this.baseUrl}/DeleteMyGroup`, { Id: groupId });
  }
}
