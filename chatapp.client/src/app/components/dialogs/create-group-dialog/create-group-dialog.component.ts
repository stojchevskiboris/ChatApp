import { ChangeDetectionStrategy, Component, OnInit } from '@angular/core';
import { MatDialogRef } from '@angular/material/dialog';
import { ToastrService } from 'ngx-toastr';
import { UserService } from '../../../services/user.service';
import { GroupService } from '../../../services/group.service';
import { UserViewModel } from '../../../models/user-view-model';
import { GroupViewModel } from '../../../models/group-view-model';

@Component({
  changeDetection: ChangeDetectionStrategy.Eager,
  standalone: false,
  selector: 'app-create-group-dialog',
  templateUrl: './create-group-dialog.component.html',
  styleUrls: ['./create-group-dialog.component.css'],
})
export class CreateGroupDialogComponent implements OnInit {
  name: string = '';
  description: string = '';
  searchQuery: string = '';
  contacts: UserViewModel[] = [];
  selectedUserIds: Set<number> = new Set<number>();
  selectedAvatarFile: File | null = null;
  avatarPreview: string | null = null;
  loading: boolean = false;
  loadingContacts: boolean = false;
  defaultAvatar = 'img/default-avatar.png';

  constructor(
    private dialogRef: MatDialogRef<CreateGroupDialogComponent>,
    private userService: UserService,
    private groupService: GroupService,
    private toastr: ToastrService
  ) {}

  ngOnInit(): void {
    this.loadingContacts = true;
    this.userService.getContacts().subscribe({
      next: (contacts: UserViewModel[]) => {
        this.contacts = contacts || [];
        this.loadingContacts = false;
      },
      error: () => {
        this.loadingContacts = false;
        this.toastr.warning('Could not load contacts');
      }
    });
  }

  get filteredContacts(): UserViewModel[] {
    const query = this.searchQuery.trim().toLowerCase();
    if (!query) {
      return this.contacts;
    }
    const words = query.split(/\s+/);
    return this.contacts.filter(c => {
      const full = `${c.firstName} ${c.lastName} ${c.username}`.toLowerCase();
      return words.every(w => full.includes(w));
    });
  }

  get selectedContacts(): UserViewModel[] {
    return this.contacts.filter(c => this.selectedUserIds.has(c.id));
  }

  isSelected(userId: number): boolean {
    return this.selectedUserIds.has(userId);
  }

  toggleContact(userId: number): void {
    if (this.selectedUserIds.has(userId)) {
      this.selectedUserIds.delete(userId);
    } else {
      this.selectedUserIds.add(userId);
    }
  }

  onAvatarSelected(event: Event): void {
    const input = event.target as HTMLInputElement;
    if (input.files && input.files.length > 0) {
      const file = input.files[0];
      if (!file.type.startsWith('image/')) {
        this.toastr.warning('Please select an image file');
        return;
      }
      if (file.size > 5 * 1024 * 1024) {
        this.toastr.warning('Image must be smaller than 5 MB');
        return;
      }
      this.selectedAvatarFile = file;
      const reader = new FileReader();
      reader.onload = () => {
        this.avatarPreview = reader.result as string;
      };
      reader.readAsDataURL(file);
    }
  }

  removeAvatar(): void {
    this.selectedAvatarFile = null;
    this.avatarPreview = null;
  }

  createGroup(): void {
    const trimmedName = this.name.trim();
    if (!trimmedName) {
      this.toastr.warning('Please enter a group name');
      return;
    }

    this.loading = true;
    this.groupService.createGroup({
      name: trimmedName,
      description: this.description.trim() || undefined,
      memberIds: Array.from(this.selectedUserIds)
    }).subscribe({
      next: (createdGroup: GroupViewModel) => {
        if (this.selectedAvatarFile && createdGroup?.id) {
          const formData = new FormData();
          formData.append('file', this.selectedAvatarFile);
          this.groupService.uploadGroupPicture(createdGroup.id, formData).subscribe({
            next: (res) => {
              createdGroup.profilePicture = res.url;
              this.loading = false;
              this.toastr.success('Group created successfully');
              this.dialogRef.close(createdGroup);
            },
            error: () => {
              this.loading = false;
              this.toastr.success('Group created (avatar upload failed)');
              this.dialogRef.close(createdGroup);
            }
          });
        } else {
          this.loading = false;
          this.toastr.success('Group created successfully');
          this.dialogRef.close(createdGroup);
        }
      },
      error: (err) => {
        this.loading = false;
        this.toastr.error(err?.error?.message || 'Failed to create group');
      }
    });
  }

  close(): void {
    this.dialogRef.close();
  }
}
