import { ChangeDetectionStrategy, ChangeDetectorRef, Component, EventEmitter, Input, Output, SimpleChange, SimpleChanges, ViewChild } from '@angular/core';
import { UserViewModel } from '../../models/user-view-model';
import { GroupViewModel } from '../../models/group-view-model';
import { GroupUserViewModel } from '../../models/group-user-view-model';
import { UserService } from '../../services/user.service';
import { GroupService } from '../../services/group.service';
import { AuthService } from '../../services/auth.service';
import { MediaPreviewDialogComponent } from '../dialogs/media-preview-dialog/media-preview-dialog.component';
import { EditGroupDialogComponent, EditGroupDialogResult } from '../dialogs/edit-group-dialog/edit-group-dialog.component';
import { MatDialog } from '@angular/material/dialog';
import { MessageViewModel } from '../../models/message-view-model';
import { MessageService } from '../../services/message.service';
import { NgScrollbar } from 'ngx-scrollbar';
import { MediaViewModel } from '../../models/media-view-model';
import { GroupRoleEnum, getGroupRoleLabel } from '../../models/enums/group-role-enum';
import { MediaMatcher } from '@angular/cdk/layout';
import { ToastrService } from 'ngx-toastr';

@Component({
  changeDetection: ChangeDetectionStrategy.Eager,
  standalone: false,
  selector: 'app-chat-settings',
  templateUrl: './chat-settings.component.html',
  styleUrl: './chat-settings.component.css'
})
export class ChatSettingsComponent {

  @ViewChild(NgScrollbar) scrollable: NgScrollbar;
  @Input() recipientId: number | null = null;
  @Input() isGroup: boolean = false;
  @Input() groupRefreshEvent: number = 0;
  @Input() newMediaMessage: MediaViewModel;
  @Output() searchMessageId = new EventEmitter<number>();
  @Output() groupChanged = new EventEmitter();
  @Output() groupLeftOrDeleted = new EventEmitter();
  @Output() closeChatSettingsBtnEmitter = new EventEmitter();

  recipient: UserViewModel = null;
  group: GroupViewModel = null;
  defaultAvatar = 'img/default-avatar.png';
  recipientProfilePicture: string = this.defaultAvatar;
  currentUserId: number = 0;
  groupRoleEnum = GroupRoleEnum;

  loading: boolean = false;
  showSearchResults: boolean = false;
  searchQuery: string = '';
  searchResults: MessageViewModel[] = [];
  loadingSearchResults: boolean = false;
  selectedMessageId: number;
  selectedMedia: MediaViewModel | null = null;
  loadingSharedMedia: boolean = true;
  sharedMedia: MediaViewModel[] = [];
  mobileQuery: MediaQueryList;
  private _mobileQueryListener: () => void;

  constructor(
    private userService: UserService,
    private groupService: GroupService,
    private messageService: MessageService,
    private authService: AuthService,
    private dialog: MatDialog,
    private toastr: ToastrService,
    private cdr: ChangeDetectorRef,
    private media: MediaMatcher
  ) {
    this.currentUserId = +(this.authService.getUserId() || 0);
    this.mobileQuery = media.matchMedia('(max-width: 991px)');
    this._mobileQueryListener = () => cdr.detectChanges();
    this.mobileQuery.addListener(this._mobileQueryListener);
  }

  ngOnInit(): void {
    this.setRecipient();
    this.getSharedMedia();
  }

  ngOnChanges(changes: SimpleChanges): void {
    const recipientChanged = changes['recipientId'] && !changes['recipientId'].firstChange;
    const isGroupChanged = changes['isGroup'] && !changes['isGroup'].firstChange;

    if (recipientChanged || isGroupChanged) {
      this.recipient = null;
      this.group = null;
      this.setRecipient();
      this.searchResults = [];
      this.sharedMedia = [];
      this.getSharedMedia();
      this.showSearchResults = false;
      this.searchQuery = '';
      this.selectedMessageId = -1;
    }

    if (changes['groupRefreshEvent'] && !changes['groupRefreshEvent'].firstChange && this.isGroup && this.recipientId) {
      this.setRecipient(false);
    }

    const mediaMessageChange: SimpleChange = changes['newMediaMessage'];
    if (mediaMessageChange != undefined
      && !mediaMessageChange.firstChange
      && mediaMessageChange.currentValue !== undefined) {
      this.sharedMedia.unshift(mediaMessageChange.currentValue);
    }
  }

  ngOnDestroy() {
    this.mobileQuery.removeListener(this._mobileQueryListener);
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

  canManageMember(member: GroupUserViewModel): boolean {
    if (!this.group || member.userId === this.currentUserId || member.role === GroupRoleEnum.Owner) {
      return false;
    }
    if (this.isOwner) {
      return true;
    }
    return this.myRole === GroupRoleEnum.Admin && member.role === GroupRoleEnum.Member;
  }

  canChangeRole(member: GroupUserViewModel): boolean {
    return this.isOwner && member.userId !== this.currentUserId;
  }

  scrollToBottom() {
    this.scrollable.scrollTo({ bottom: -500, duration: 300 });
  }

  setRecipient(withLoading: boolean = true): void {
    if (withLoading) {
      this.loading = true;
    }

    if (this.isGroup) {
      this.groupService.getGroupDetails(this.recipientId).subscribe({
        next: (model: GroupViewModel) => {
          this.group = model;
          this.recipient = null;
          this.recipientProfilePicture = model.profilePicture || this.defaultAvatar;
          this.loading = false;
          this.cdr.detectChanges();
        },
        error: () => {
          this.loading = false;
        }
      });
      return;
    }

    this.userService.getUserDetails(this.recipientId).subscribe({
      next: (model: UserViewModel) => {
        this.recipient = new UserViewModel();
        this.recipient = model;
        this.group = null;
        this.recipientProfilePicture = model.profilePicture || this.defaultAvatar;
      },
      error: () => {
        this.loading = false;
      },
      complete: () => {
        this.loading = false;
      },
    });
  }

  openEditGroupDialog(initialTab: number = 0, openAddMembers: boolean = false): void {
    if (!this.isGroup || !this.group) {
      return;
    }
    const dialogRef = this.dialog.open(EditGroupDialogComponent, {
      width: '540px',
      maxWidth: '95vw',
      data: { groupId: this.group.id, initialTab, openAddMembers }
    });

    dialogRef.afterClosed().subscribe((result: EditGroupDialogResult) => {
      if (!result) {
        return;
      }
      if (result.action === 'left' || result.action === 'deleted') {
        this.groupChanged.emit();
        this.groupLeftOrDeleted.emit();
      } else if (result.action === 'updated') {
        this.setRecipient(false);
        this.groupChanged.emit();
      }
    });
  }

  updateMemberRole(member: GroupUserViewModel, newRole: GroupRoleEnum): void {
    if (!this.group) {
      return;
    }
    this.groupService.updateMemberRole(this.group.id, member.userId, newRole).subscribe({
      next: (updated: GroupViewModel) => {
        this.group = updated;
        this.groupChanged.emit();
        this.toastr.success(`Updated ${member.firstName}'s role to ${getGroupRoleLabel(newRole)}`);
      },
      error: (err) => {
        this.toastr.error(err?.error?.message || 'Failed to update role');
      }
    });
  }

  removeMember(member: GroupUserViewModel): void {
    if (!this.group) {
      return;
    }
    this.groupService.removeMember(this.group.id, member.userId).subscribe({
      next: (updated: GroupViewModel) => {
        this.group = updated;
        this.groupChanged.emit();
        this.toastr.info(`Removed ${member.firstName} from group`);
      },
      error: (err) => {
        this.toastr.error(err?.error?.message || 'Failed to remove member');
      }
    });
  }

  getSharedMedia() {
    this.loadingSharedMedia = true;
    this.messageService.getSharedMedia(this.recipientId, this.isGroup).subscribe({
      next: (media: MediaViewModel[]) => {
        this.sharedMedia = media || [];
        this.loadingSharedMedia = false;
      },
      error: () => {
        this.loadingSharedMedia = false;
      },
      complete: () => {
        this.loadingSharedMedia = false;
      }
    });
  }

  searchMessages(): void {
    this.searchResults = [];
    if (!this.searchQuery.trim()) {
      return;
    }
    this.loadingSearchResults = true;
    this.messageService.searchMessages(this.recipientId, this.searchQuery, this.isGroup).subscribe({
      next: (results: MessageViewModel[]) => {
        this.searchResults = results || [];
        this.loadingSearchResults = false;
        this.showSearchResults = true;
        this.scrollToBottom();
      },
      error: () => {
        this.loadingSearchResults = false;
      },
      complete: () => {
        this.loadingSearchResults = false;
      }
    });
  }

  onSelectSearchResult(messageId: number): void {
    this.searchMessageId.emit(-1);
    setTimeout(() => {
      this.searchMessageId.emit(messageId);
      this.selectedMessageId = messageId;
    }, 50);
  }

  openMediaPreview(media: MediaViewModel) {
    this.dialog.open(MediaPreviewDialogComponent, {
      data: { media, sharedMedia: this.sharedMedia },
      maxWidth: '90vw',
      maxHeight: '90svh',
      height: '90%',
      width: '90%',
      autoFocus: false,
    });
  }

  closeMediaPreview() {
    this.dialog.closeAll();
  }

  closeChatSettingsWindow() {
    this.closeChatSettingsBtnEmitter.emit();
  }

  navigateMedia(direction: number) {
    if (!this.selectedMedia) return;
    const currentIndex = this.sharedMedia.findIndex(
      (m) => m.id === this.selectedMedia!.id
    );
    const newIndex = currentIndex + direction;

    if (newIndex >= 0 && newIndex < this.sharedMedia.length) {
      this.selectedMedia = this.sharedMedia[newIndex];
    }
  }

  hasOlderMedia(): boolean {
    if (!this.selectedMedia) return false;
    const currentIndex = this.sharedMedia.findIndex(
      (m) => m.id === this.selectedMedia!.id
    );
    return currentIndex > 0;
  }

  hasNewerMedia(): boolean {
    if (!this.selectedMedia) return false;
    const currentIndex = this.sharedMedia.findIndex(
      (m) => m.id === this.selectedMedia!.id
    );
    return currentIndex < this.sharedMedia.length - 1;
  }
}
