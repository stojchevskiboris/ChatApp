import { ChangeDetectionStrategy, Component, Inject, OnInit } from '@angular/core';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { ToastrService } from 'ngx-toastr';
import { GroupService } from '../../../services/group.service';
import { UserService } from '../../../services/user.service';
import { AuthService } from '../../../services/auth.service';
import { GroupViewModel } from '../../../models/group-view-model';
import { GroupUserViewModel } from '../../../models/group-user-view-model';
import { UserViewModel } from '../../../models/user-view-model';
import { GroupRoleEnum, getGroupRoleLabel } from '../../../models/enums/group-role-enum';

export interface EditGroupDialogData {
  groupId: number;
  initialTab?: number;
  openAddMembers?: boolean;
}

export interface EditGroupDialogResult {
  action: 'updated' | 'left' | 'deleted';
  group?: GroupViewModel;
}

@Component({
  changeDetection: ChangeDetectionStrategy.Eager,
  standalone: false,
  selector: 'app-edit-group-dialog',
  templateUrl: './edit-group-dialog.component.html',
  styleUrls: ['./edit-group-dialog.component.css'],
})
export class EditGroupDialogComponent implements OnInit {
  group: GroupViewModel | null = null;
  name: string = '';
  description: string = '';
  selectedTabIndex: number = 0;
  loading: boolean = false;
  savingDetails: boolean = false;

  currentUserId: number = 0;
  defaultAvatar = 'img/default-avatar.png';
  groupRoleEnum = GroupRoleEnum;

  // Add members section
  showAddMembers: boolean = false;
  contacts: UserViewModel[] = [];
  contactsLoaded: boolean = false;
  memberSearchQuery: string = '';
  selectedToAdd: Set<number> = new Set<number>();

  // Confirmation mode
  confirmAction: 'leave' | 'delete' | null = null;

  constructor(
    private dialogRef: MatDialogRef<EditGroupDialogComponent>,
    @Inject(MAT_DIALOG_DATA) public data: EditGroupDialogData,
    private groupService: GroupService,
    private userService: UserService,
    private authService: AuthService,
    private toastr: ToastrService
  ) {
    this.currentUserId = +(this.authService.getUserId() || 0);
    if (data?.initialTab !== undefined) {
      this.selectedTabIndex = data.initialTab;
    }
    if (data?.openAddMembers) {
      this.selectedTabIndex = 1;
      this.showAddMembers = true;
    }
  }

  ngOnInit(): void {
    this.loadGroupDetails();
    if (this.showAddMembers) {
      this.loadContacts();
    }
  }

  loadGroupDetails(): void {
    this.loading = true;
    this.groupService.getGroupDetails(this.data.groupId).subscribe({
      next: (group: GroupViewModel) => {
        this.group = group;
        this.name = group.name || '';
        this.description = group.description || '';
        this.loading = false;
      },
      error: (err) => {
        this.loading = false;
        this.toastr.error(err?.error?.message || 'Could not load group details');
        this.dialogRef.close();
      }
    });
  }

  loadContacts(): void {
    if (this.contactsLoaded) {
      return;
    }
    this.userService.getContacts().subscribe({
      next: (contacts: UserViewModel[]) => {
        this.contacts = contacts || [];
        this.contactsLoaded = true;
      },
      error: () => {
        this.toastr.warning('Could not load contacts');
      }
    });
  }

  get myRole(): GroupRoleEnum {
    return (this.group?.currentUserRole ?? GroupRoleEnum.Member) as GroupRoleEnum;
  }

  get isOwner(): boolean {
    return this.myRole === GroupRoleEnum.Owner;
  }

  get isAdminOrOwner(): boolean {
    return this.myRole >= GroupRoleEnum.Admin;
  }

  get availableContactsToAdd(): UserViewModel[] {
    const existingIds = new Set((this.group?.members || []).map(m => m.userId));
    let filtered = this.contacts.filter(c => !existingIds.has(c.id));
    const query = this.memberSearchQuery.trim().toLowerCase();
    if (query) {
      const words = query.split(/\s+/);
      filtered = filtered.filter(c => {
        const full = `${c.firstName} ${c.lastName} ${c.username}`.toLowerCase();
        return words.every(w => full.includes(w));
      });
    }
    return filtered;
  }

  getRoleLabel(role: number): string {
    return getGroupRoleLabel(role);
  }

  getRoleBadgeClass(role: number): string {
    switch (role) {
      case GroupRoleEnum.Owner:
        return 'role-owner';
      case GroupRoleEnum.Admin:
        return 'role-admin';
      default:
        return 'role-member';
    }
  }

  canManageMember(member: GroupUserViewModel): boolean {
    if (!this.group || member.userId === this.currentUserId) {
      return false;
    }
    if (member.role === GroupRoleEnum.Owner) {
      return false;
    }
    if (this.isOwner) {
      return true;
    }
    if (this.myRole === GroupRoleEnum.Admin && member.role === GroupRoleEnum.Member) {
      return true;
    }
    return false;
  }

  canChangeRole(member: GroupUserViewModel): boolean {
    return this.isOwner && member.userId !== this.currentUserId;
  }

  isMemberActive(lastActive: any): boolean {
    if (!lastActive || isNaN(new Date(lastActive).getTime())) {
      return false;
    }
    const date = typeof lastActive === 'string' && lastActive.includes('T')
      ? new Date(lastActive.endsWith('Z') ? lastActive : lastActive + 'Z')
      : new Date(lastActive);
    const diffInMinutes = Math.floor((Date.now() - date.getTime()) / (1000 * 60));
    return diffInMinutes < 5;
  }

  saveDetails(): void {
    if (!this.group || !this.isAdminOrOwner) {
      return;
    }
    const trimmedName = this.name.trim();
    if (!trimmedName) {
      this.toastr.warning('Group name is required');
      return;
    }

    this.savingDetails = true;
    this.groupService.updateGroupDetails({
      id: this.group.id,
      name: trimmedName,
      description: this.description.trim() || undefined
    }).subscribe({
      next: (updated: GroupViewModel) => {
        this.group = updated;
        this.name = updated.name;
        this.description = updated.description || '';
        this.savingDetails = false;
        this.toastr.success('Group details updated');
      },
      error: (err) => {
        this.savingDetails = false;
        this.toastr.error(err?.error?.message || 'Failed to update group details');
      }
    });
  }

  onAvatarSelected(event: Event): void {
    if (!this.group || !this.isAdminOrOwner) {
      return;
    }
    const input = event.target as HTMLInputElement;
    if (!input.files || input.files.length === 0) {
      return;
    }
    const file = input.files[0];
    if (!file.type.startsWith('image/')) {
      this.toastr.warning('Please select an image file');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      this.toastr.warning('Image must be smaller than 5 MB');
      return;
    }

    this.loading = true;
    const formData = new FormData();
    formData.append('file', file);
    this.groupService.uploadGroupPicture(this.group.id, formData).subscribe({
      next: (res) => {
        if (this.group) {
          this.group.profilePicture = res.url;
        }
        this.loading = false;
        this.toastr.success('Group picture updated');
      },
      error: (err) => {
        this.loading = false;
        this.toastr.error(err?.error?.message || 'Failed to upload group picture');
      }
    });
  }

  removeGroupPicture(): void {
    if (!this.group || !this.isAdminOrOwner) {
      return;
    }
    this.loading = true;
    this.groupService.removeGroupPicture(this.group.id).subscribe({
      next: () => {
        if (this.group) {
          this.group.profilePicture = null;
        }
        this.loading = false;
        this.toastr.info('Group picture removed');
      },
      error: (err) => {
        this.loading = false;
        this.toastr.error(err?.error?.message || 'Failed to remove group picture');
      }
    });
  }

  toggleAddMembersPanel(): void {
    this.showAddMembers = !this.showAddMembers;
    this.selectedToAdd.clear();
    this.memberSearchQuery = '';
    if (this.showAddMembers) {
      this.loadContacts();
    }
  }

  toggleContactToAdd(userId: number): void {
    if (this.selectedToAdd.has(userId)) {
      this.selectedToAdd.delete(userId);
    } else {
      this.selectedToAdd.add(userId);
    }
  }

  addSelectedMembers(): void {
    if (!this.group || this.selectedToAdd.size === 0) {
      return;
    }
    this.loading = true;
    this.groupService.addMembers(this.group.id, Array.from(this.selectedToAdd)).subscribe({
      next: (updated: GroupViewModel) => {
        this.group = updated;
        this.selectedToAdd.clear();
        this.showAddMembers = false;
        this.loading = false;
        this.toastr.success('Members added successfully');
      },
      error: (err) => {
        this.loading = false;
        this.toastr.error(err?.error?.message || 'Failed to add members');
      }
    });
  }

  updateRole(member: GroupUserViewModel, newRole: GroupRoleEnum): void {
    if (!this.group) {
      return;
    }
    this.loading = true;
    this.groupService.updateMemberRole(this.group.id, member.userId, newRole).subscribe({
      next: (updated: GroupViewModel) => {
        this.group = updated;
        this.loading = false;
        this.toastr.success(`Updated ${member.firstName}'s role to ${getGroupRoleLabel(newRole)}`);
      },
      error: (err) => {
        this.loading = false;
        this.toastr.error(err?.error?.message || 'Failed to update role');
      }
    });
  }

  removeMember(member: GroupUserViewModel): void {
    if (!this.group) {
      return;
    }
    this.loading = true;
    this.groupService.removeMember(this.group.id, member.userId).subscribe({
      next: (updated: GroupViewModel) => {
        this.group = updated;
        this.loading = false;
        this.toastr.info(`Removed ${member.firstName} ${member.lastName} from group`);
      },
      error: (err) => {
        this.loading = false;
        this.toastr.error(err?.error?.message || 'Failed to remove member');
      }
    });
  }

  requestLeave(): void {
    this.confirmAction = 'leave';
  }

  requestDelete(): void {
    this.confirmAction = 'delete';
  }

  cancelConfirm(): void {
    this.confirmAction = null;
  }

  confirmLeaveGroup(): void {
    if (!this.group) {
      return;
    }
    this.loading = true;
    this.groupService.leaveGroup(this.group.id).subscribe({
      next: () => {
        this.loading = false;
        this.toastr.info('You left the group');
        const result: EditGroupDialogResult = { action: 'left', group: this.group || undefined };
        this.dialogRef.close(result);
      },
      error: (err) => {
        this.loading = false;
        this.confirmAction = null;
        this.toastr.error(err?.error?.message || 'Failed to leave group');
      }
    });
  }

  confirmDeleteGroup(): void {
    if (!this.group) {
      return;
    }
    this.loading = true;
    this.groupService.deleteGroup(this.group.id).subscribe({
      next: () => {
        this.loading = false;
        this.toastr.info('Group deleted');
        const result: EditGroupDialogResult = { action: 'deleted', group: this.group || undefined };
        this.dialogRef.close(result);
      },
      error: (err) => {
        this.loading = false;
        this.confirmAction = null;
        this.toastr.error(err?.error?.message || 'Failed to delete group');
      }
    });
  }

  close(): void {
    const result: EditGroupDialogResult = { action: 'updated', group: this.group || undefined };
    this.dialogRef.close(result);
  }
}
