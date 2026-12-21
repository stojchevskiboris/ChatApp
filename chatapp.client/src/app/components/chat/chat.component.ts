import { ChangeDetectionStrategy, AfterViewChecked, AfterViewInit, ChangeDetectorRef, Component, EventEmitter, inject, Input, OnChanges, OnDestroy, OnInit, Output, SimpleChanges, ViewChild } from '@angular/core';
import { CdkTextareaAutosize } from '@angular/cdk/text-field';
import { HttpErrorResponse } from '@angular/common/http';
import { MatDialog } from '@angular/material/dialog';
import { NgScrollbar } from 'ngx-scrollbar';
import { AuthService } from '../../services/auth.service';
import { MessageViewModel } from '../../models/message-view-model';
import { UserViewModel } from '../../models/user-view-model';
import { GroupViewModel } from '../../models/group-view-model';
import { UserService } from '../../services/user.service';
import { GroupService } from '../../services/group.service';
import { interval, Subscription } from 'rxjs';
import { MessageService } from '../../services/message.service';
import { MediaMessageModel } from '../../models/media-message-model';
import { MessageMediaViewModel } from '../../models/message-media-view-model';
import { MediaViewModel } from '../../models/media-view-model';
import { MediaPreviewDialogComponent } from '../dialogs/media-preview-dialog/media-preview-dialog.component';
import { EditGroupDialogComponent, EditGroupDialogResult } from '../dialogs/edit-group-dialog/edit-group-dialog.component';
import { SignalRService } from '../../services/signalr.service';
import { RecentChatViewModel } from '../../models/recent-chat-view-model';
import { ScrollDirection } from '../../models/enums/scroll-direction-enum';
import { MessagesChatModel } from '../../models/messages-chat-model';
import { GroupRoleEnum } from '../../models/enums/group-role-enum';
import { MediaMatcher } from '@angular/cdk/layout';
import { ToastrService } from 'ngx-toastr';

interface TypingUser {
  userId: number;
  name: string;
  profilePicture: string;
  timeoutId: any;
}

@Component({
  changeDetection: ChangeDetectionStrategy.Eager,
  standalone: false,
  selector: 'app-chat',
  templateUrl: './chat.component.html',
  styleUrl: './chat.component.css'
})
export class ChatComponent implements OnInit, OnChanges, OnDestroy, AfterViewInit, AfterViewChecked {

  @Input() recipientId: number | null = null;
  @Input() isGroup: boolean = false;
  @Input() searchedMessageId: number = -1;
  @Input() groupRefreshEvent: number = 0;
  @Output() toggleChatSettings = new EventEmitter();
  @Output() newSentChatMessage = new EventEmitter<RecentChatViewModel>();
  @Output() newSharedMedia = new EventEmitter<MediaViewModel>();
  @Output() groupChanged = new EventEmitter();
  @Output() closeChatBtnEmitter = new EventEmitter();
  @Output() closeChatBtnDesktopEmitter = new EventEmitter();

  @ViewChild(NgScrollbar) scrollable: NgScrollbar;
  @ViewChild('messageInput') messageInput: any;
  @ViewChild('fileInput') fileInput: any;
  @ViewChild('autosize') autosize: CdkTextareaAutosize;

  private dialogRefManager = inject(MatDialog);
  currentUserId: number = 0;
  currentUser: UserViewModel;
  recipient: UserViewModel = null;
  group: GroupViewModel = null;
  messages: MessageViewModel[] = [];

  hasScrolledToBottom: boolean = false;
  showScrollToBottom = false;
  canBlurSearchMessage: number = 0;
  defaultAvatar = 'img/default-avatar.png';
  newMessage: string = '';
  showGifSearch: boolean = false;
  isMediaSelected: boolean = false;
  selectedMedia: MediaMessageModel[] = [];
  maxFileSizeMB: number = 20;
  errorMessage: string | null = null;
  recipientProfilePicture: string = this.defaultAvatar;
  loading: boolean = false;
  hasFetchedMessages: boolean = false;
  setRecipientSubscription: Subscription;
  selectedMediaFromChat: MediaViewModel | null = null;
  sharedMedia: MediaViewModel[] = [];
  noMessages: boolean = false;
  noOlderMessages: boolean = false;
  oldestMessageId: number = 0;
  loadingOlderMessages = false;
  canLoadMessagesSemaphore = true;
  fetchingOlderMessages = false;
  prevScrollPosMessages = 0;

  // Direct typing indicator
  recipientIsTyping: boolean = false;
  recipientIsTypingCounter: number = 0;
  typingText: string = 'Typing';
  typingInterval: any;

  // Group multi-user typing indicator
  typingUsers: Map<number, TypingUser> = new Map<number, TypingUser>();
  private lastTypingSentAt: number = 0;

  groupRoleEnum = GroupRoleEnum;
  mobileQuery: MediaQueryList;
  private _mobileQueryListener: () => void;
  private hasInitialized = false;

  // Bound SignalR handlers for clean unsubscription
  private readonly handleReceiveMessage = (userFromId: number, message: MessageViewModel) => {
    if (!this.isGroup && userFromId === this.recipientId) {
      this.recipientIsTyping = false;
      this.messages.push(message);
      if (message.hasMedia) {
        const media = this.mapToMediaViewModel(message);
        this.sharedMedia.push(media);
        this.addMediaToChatSettings(message);
      }
      this.messageService.setMessageSeen(message.id).subscribe(() => {
        this.signalrService.setMessageSeen(this.recipientId, message.id).then(() => { });
      });
      this.cdr.detectChanges();
      this.scrollToBottom();
    }
  };

  private readonly handleReceiveGroupMessage = (groupId: number, message: MessageViewModel) => {
    if (this.isGroup && groupId === this.recipientId) {
      this.removeTypingUser(message.senderId);
      if (message.senderId === this.currentUserId) {
        return;
      }
      this.messages.push(message);
      if (message.hasMedia) {
        const media = this.mapToMediaViewModel(message);
        this.sharedMedia.push(media);
        this.addMediaToChatSettings(message);
      }
      this.cdr.detectChanges();
      this.scrollToBottom();
    }
  };

  private readonly handleDeletedMessage = (userFromId: number, messageId: number) => {
    if (!this.isGroup && messageId != null && messageId != 0) {
      this.messages = this.messages.filter(message => message.id !== messageId);
      this.cdr.detectChanges();
    }
  };

  private readonly handleDeletedGroupMessage = (groupId: number, messageId: number) => {
    if (this.isGroup && groupId === this.recipientId && messageId != null && messageId != 0) {
      this.messages = this.messages.filter(message => message.id !== messageId);
      this.cdr.detectChanges();
    }
  };

  private readonly handleSeenMessage = (userFromId: number, messageId: number) => {
    if (!this.isGroup && messageId != null && messageId != 0) {
      const message = this.messages.find(m => m.id === messageId);
      if (message) {
        this.messages
          .filter(m => m.id <= messageId && m.senderId === this.currentUserId)
          .forEach(m => m.isSeen = true);
      }
      this.cdr.detectChanges();
    }
  };

  private readonly handleUserTyping = (userFromId: number) => {
    if (!this.isGroup && userFromId === this.recipientId) {
      this.messages.forEach(m => m.isSeen = true);
      this.recipientIsTyping = true;
      this.recipientIsTypingCounter++;
      this.startTypingAnimation();
      setTimeout(() => {
        this.recipientIsTypingCounter--;
        if (this.recipientIsTypingCounter === 0) {
          this.recipientIsTyping = false;
          this.stopTypingAnimation();
        }
        this.cdr.detectChanges();
      }, 3500);
      this.cdr.detectChanges();
      this.scrollToBottom();
    }
  };

  private readonly handleGroupUserTyping = (groupId: number, userFromId: number, senderName: string, senderProfilePicture: string) => {
    if (!this.isGroup || groupId !== this.recipientId || userFromId === this.currentUserId) {
      return;
    }

    const existing = this.typingUsers.get(userFromId);
    if (existing?.timeoutId) {
      clearTimeout(existing.timeoutId);
    }

    const timeoutId = setTimeout(() => {
      this.typingUsers.delete(userFromId);
      this.cdr.detectChanges();
    }, 3500);

    this.typingUsers.set(userFromId, {
      userId: userFromId,
      name: senderName || 'Someone',
      profilePicture: senderProfilePicture || this.defaultAvatar,
      timeoutId
    });

    this.cdr.detectChanges();
    this.scrollToBottom();
  };

  constructor(
    private authService: AuthService,
    private userService: UserService,
    private groupService: GroupService,
    private messageService: MessageService,
    private signalrService: SignalRService,
    private cdr: ChangeDetectorRef,
    private dialog: MatDialog,
    private media: MediaMatcher,
    private toastr: ToastrService
  ) {
    this.currentUserId = +this.authService.getUserId();
    this.mobileQuery = media.matchMedia('(max-width: 991px)');
    this._mobileQueryListener = () => cdr.detectChanges();
    this.mobileQuery.addListener(this._mobileQueryListener);
  }

  ngOnInit(): void {
    this.getCurrentUserDetails()
      .then(() => this.setRecipient())
      .then(() => this.getRecentMessages())
      .then(() => this.connectSignalR())
      .catch(() => { });

    this.setRecipientSubscription = interval(60000).subscribe(() => {
      this.setRecipient(false);
    });
  }

  getCurrentUserDetails(): Promise<void> {
    return new Promise((resolve, reject) => {
      this.userService.getCurrentUserDetails().subscribe({
        next: (response: UserViewModel) => {
          if (response) {
            this.currentUser = response;
            resolve();
          }
        },
        error: (error) => {
          reject(error);
        }
      });
    });
  }

  ngOnDestroy() {
    if (this.setRecipientSubscription) {
      this.setRecipientSubscription.unsubscribe();
    }
    this.mobileQuery.removeListener(this._mobileQueryListener);
    this.clearAllTypingUsers();
    this.stopTypingAnimation();

    const connection = this.signalrService.getHubConnection();
    if (connection) {
      connection.off('ReceiveMessage', this.handleReceiveMessage);
      connection.off('ReceiveGroupMessage', this.handleReceiveGroupMessage);
      connection.off('DeletedMessage', this.handleDeletedMessage);
      connection.off('DeletedGroupMessage', this.handleDeletedGroupMessage);
      connection.off('SeenMessage', this.handleSeenMessage);
      connection.off('OnUserTyping', this.handleUserTyping);
      connection.off('OnGroupUserTyping', this.handleGroupUserTyping);
    }
  }

  ngAfterViewInit(): void {
    this.focusToInput();
  }

  ngAfterViewChecked() {
    if (!this.hasScrolledToBottom) {
      try {
        this.scrollToBottom();
        this.hasScrolledToBottom = true;
      } catch { }
    }
  }

  ngOnChanges(changes: SimpleChanges): void {
    const recipientChanged = changes['recipientId'] && !changes['recipientId'].firstChange;
    const isGroupChanged = changes['isGroup'] && !changes['isGroup'].firstChange;

    if (recipientChanged || isGroupChanged) {
      this.noMessages = false;
      this.oldestMessageId = 0;
      this.searchedMessageId = -1;
      this.emptyMessages();
      this.recipient = null;
      this.group = null;
      this.setRecipient();
      this.getRecentMessages();
      this.newMessage = '';
      this.focusToInput();
      this.hasScrolledToBottom = false;
      this.noOlderMessages = false;
      this.loadingOlderMessages = false;
      this.canLoadMessagesSemaphore = true;
      this.fetchingOlderMessages = false;
      this.recipientIsTyping = false;
      this.recipientIsTypingCounter = 0;
      this.clearAllTypingUsers();
    }

    if (changes['groupRefreshEvent'] && !changes['groupRefreshEvent'].firstChange && this.isGroup && this.recipientId) {
      this.setRecipient(false);
    }

    this.cdr.detectChanges();

    if (changes['searchedMessageId'] && !changes['searchedMessageId'].firstChange) {
      this.searchMessage();
    }
  }

  get typingUsersList(): TypingUser[] {
    return Array.from(this.typingUsers.values());
  }

  get groupTypingText(): string {
    const users = this.typingUsersList;
    if (users.length === 0) {
      return '';
    }
    const firstNames = users.map(u => (u.name || 'Someone').split(' ')[0]);
    if (firstNames.length === 1) {
      return `${firstNames[0]} is typing`;
    }
    if (firstNames.length === 2) {
      return `${firstNames[0]} and ${firstNames[1]} are typing`;
    }
    const remaining = firstNames.length - 2;
    return `${firstNames[0]}, ${firstNames[1]} and ${remaining} other${remaining > 1 ? 's' : ''} are typing`;
  }

  get isCurrentUserGroupAdminOrOwner(): boolean {
    if (!this.isGroup || !this.group) {
      return false;
    }
    return (this.group.currentUserRole ?? GroupRoleEnum.Member) >= GroupRoleEnum.Admin;
  }

  canDeleteMessage(message: MessageViewModel): boolean {
    if (message.senderId === this.currentUserId) {
      return true;
    }
    return this.isGroup && this.isCurrentUserGroupAdminOrOwner;
  }

  emptyMessages() {
    this.messages = [];
  }

  getRecentMessages(): Promise<void> {
    return new Promise((resolve, reject) => {
      this.messageService.getRecentMessages(this.recipientId, this.isGroup).subscribe({
        next: (result: MessagesChatModel) => {
          const messages: MessageViewModel[] = result.messages || [];
          this.oldestMessageId = result.oldestMessageId;
          if (!messages || messages.length === 0) {
            this.noMessages = true;
          }
          this.messages = messages;
          this.sharedMedia = messages
            .filter(x => x.hasMedia)
            .map(msg => this.mapToMediaViewModel(msg));
          this.hasFetchedMessages = true;
          this.cdr.detectChanges();
          if (!this.isGroup) {
            const lastMessageId = this.messages.length > 0 ? this.messages[this.messages.length - 1].id : 0;
            this.signalrService.setMessageSeen(this.recipientId, lastMessageId).then(() => { });
          }
          resolve();
        },
        error: (error: HttpErrorResponse) => {
          this.hasFetchedMessages = true;
          reject(error);
        },
        complete: () => {
          this.hasFetchedMessages = true;
          this.scrollToBottom(true);
          resolve();
        }
      });
    });
  }

  connectSignalR(): Promise<void> {
    return new Promise((resolve) => {
      const connection = this.signalrService.getHubConnection();
      if (connection) {
        connection.on('ReceiveMessage', this.handleReceiveMessage);
        connection.on('ReceiveGroupMessage', this.handleReceiveGroupMessage);
        connection.on('DeletedMessage', this.handleDeletedMessage);
        connection.on('DeletedGroupMessage', this.handleDeletedGroupMessage);
        connection.on('SeenMessage', this.handleSeenMessage);
        connection.on('OnUserTyping', this.handleUserTyping);
        connection.on('OnGroupUserTyping', this.handleGroupUserTyping);
      }
      resolve();
    });
  }

  private removeTypingUser(userId: number): void {
    const existing = this.typingUsers.get(userId);
    if (existing?.timeoutId) {
      clearTimeout(existing.timeoutId);
    }
    this.typingUsers.delete(userId);
  }

  private clearAllTypingUsers(): void {
    this.typingUsers.forEach(user => {
      if (user.timeoutId) {
        clearTimeout(user.timeoutId);
      }
    });
    this.typingUsers.clear();
  }

  typing() {
    if (this.newMessage != '') {
      const now = Date.now();
      if (now - this.lastTypingSentAt < 1000) {
        return;
      }
      this.lastTypingSentAt = now;
      if (this.isGroup) {
        this.signalrService.onGroupTypingEvent(this.recipientId).then(() => { });
      } else {
        this.signalrService.onTypingEvent(this.recipientId).then(() => { });
      }
    }
  }

  startTypingAnimation() {
    if (!this.typingInterval) {
      let dots = 0;
      this.typingInterval = setInterval(() => {
        dots = (dots + 1) % 4;
        this.typingText = 'Typing' + '.'.repeat(dots);
      }, 500);
    }
  }

  stopTypingAnimation() {
    if (this.typingInterval) {
      clearInterval(this.typingInterval);
      this.typingInterval = null;
      this.typingText = 'Typing';
    }
  }

  handleMediaUpload(event: Event): void {
    let mediaToUpload = 0;
    const input = event.target as HTMLInputElement;
    this.errorMessage = null;
    if (input.files && input.files.length > 0) {
      this.isMediaSelected = true;
      this.newMessage = '';
      for (let i = 0; i < input.files.length; i++) {
        const file = input.files[i];
        if (file.size > this.maxFileSizeMB * 1024 * 1024) {
          this.errorMessage = `File ${file.name} exceeds the maximum allowed size of ${this.maxFileSizeMB} MB.`;
          continue;
        }
        mediaToUpload++;
        const reader = new FileReader();
        reader.onload = () => {
          this.selectedMedia.push({
            file: file,
            preview: reader.result as string,
            type: file.type,
          });
        };
        reader.readAsDataURL(file);
      }
    } else {
      this.isMediaSelected = false;
    }
    if (mediaToUpload == 0) {
      this.isMediaSelected = false;
    }
    mediaToUpload = 0;
  }

  removeMedia(index: number): void {
    this.selectedMedia.splice(index, 1);
    this.isMediaSelected = this.selectedMedia.length > 0;
    setTimeout(() => {
      this.focusToInput();
    }, 100);
  }

  onImageUploadClick() {
    this.fileInput.nativeElement.click();
    this.showGifSearch = false;
  }

  handleGifSelected(gifUrl: string): void {
    this.messageService.uploadGif(gifUrl).subscribe({
      next: (uploadResponse) => {
        if (uploadResponse.url) {
          const media: MessageMediaViewModel = {
            id: -5,
            messageId: -5,
            url: uploadResponse.url,
            fileType: uploadResponse.contentType,
            fileSize: uploadResponse.fileLength,
            createdAt: new Date().toISOString(),
            modifiedAt: new Date().toISOString()
          };
          const mediaMessage: MessageViewModel = {
            id: -5,
            senderId: this.currentUserId,
            senderFirstName: this.currentUser?.firstName,
            senderLastName: this.currentUser?.lastName,
            senderUsername: this.currentUser?.username,
            senderProfilePicture: this.currentUser?.profilePicture,
            recipientId: this.recipientId || 0,
            isGroupMessage: this.isGroup,
            groupId: this.isGroup ? this.recipientId : null,
            content: uploadResponse.url,
            type: 'image/gif',
            media: media,
            hasMedia: true,
            isSeen: false,
            parentMessageId: 0,
            createdAt: new Date().toISOString(),
            modifiedAt: new Date().toISOString(),
          };

          this.emitNewSentMessage(mediaMessage);
          this.addMediaToChatSettings(mediaMessage);
          this.messages.push(mediaMessage);
          const item = this.mapToMediaViewModel(mediaMessage);
          this.sharedMedia.push(item);
          this.scrollToBottom(true);
          this.messageService.sendMessage(mediaMessage).subscribe({
            next: (response: number) => {
              mediaMessage.id = response;
              if (this.isGroup) {
                this.signalrService.sendGroupMessage(this.recipientId, mediaMessage).then(() => { });
              } else {
                this.signalrService.sendMessage(this.recipientId, mediaMessage).then(() => { });
              }
            },
            error: () => { },
            complete: () => {
              this.loading = false;
            },
          });
        }
      },
      error: () => {
        this.loading = false;
      },
    });

    this.scrollToBottom();
    this.showGifSearch = false;
  }

  toggleGifSearch(): void {
    this.showGifSearch = !this.showGifSearch;
  }

  hideGifSearch() {
    this.showGifSearch = false;
  }

  handleKeydown(event: KeyboardEvent): void {
    const isMobile = /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(navigator.userAgent);

    if (event.key === 'Enter') {
      if (event.shiftKey || isMobile) {
        return;
      }
      event.preventDefault();
      this.sendMessage();
      this.newMessage = '';
    }
  }

  sendMessage(event: any = null): void {
    if (event) {
      event.preventDefault();
    }

    // Text Message
    if (this.newMessage.trim()) {
      const textMessage: MessageViewModel = {
        id: -5,
        senderId: this.currentUserId,
        senderFirstName: this.currentUser?.firstName,
        senderLastName: this.currentUser?.lastName,
        senderUsername: this.currentUser?.username,
        senderProfilePicture: this.currentUser?.profilePicture,
        recipientId: this.recipientId || 0,
        isGroupMessage: this.isGroup,
        groupId: this.isGroup ? this.recipientId : null,
        content: this.newMessage.trim(),
        hasMedia: false,
        type: 'text',
        media: null,
        isSeen: false,
        parentMessageId: 0,
        createdAt: new Date().toISOString(),
        modifiedAt: new Date().toISOString(),
      };

      this.emitNewSentMessage(textMessage);
      this.messages.push(textMessage);
      this.scrollToBottom(true);
      this.newMessage = '';
      this.lastTypingSentAt = 0;
      this.messageService.sendMessage(textMessage).subscribe({
        next: (response: number) => {
          textMessage.id = response;
          if (this.isGroup) {
            this.signalrService.sendGroupMessage(this.recipientId, textMessage).then(() => { });
          } else {
            this.signalrService.sendMessage(this.recipientId, textMessage).then(() => { });
          }
        },
        error: () => { },
        complete: () => { },
      });
    }

    // Media Message
    if (this.selectedMedia.length > 0) {
      this.selectedMedia.forEach((media, index) => {
        const formData = new FormData();
        formData.append('file', media.file);

        this.messageService.uploadMedia(formData).subscribe({
          next: (uploadResponse) => {
            if (uploadResponse.url) {
              const mediaModel: MessageMediaViewModel = {
                id: -5,
                messageId: -5,
                url: uploadResponse.url,
                fileType: uploadResponse.contentType,
                fileSize: uploadResponse.fileLength,
                createdAt: new Date().toISOString(),
                modifiedAt: new Date().toISOString()
              };
              const mediaMessage: MessageViewModel = {
                id: -5,
                senderId: this.currentUserId,
                senderFirstName: this.currentUser?.firstName,
                senderLastName: this.currentUser?.lastName,
                senderUsername: this.currentUser?.username,
                senderProfilePicture: this.currentUser?.profilePicture,
                recipientId: this.recipientId || 0,
                isGroupMessage: this.isGroup,
                groupId: this.isGroup ? this.recipientId : null,
                content: uploadResponse.url,
                type: mediaModel.fileType,
                media: mediaModel,
                hasMedia: true,
                isSeen: false,
                parentMessageId: 0,
                createdAt: new Date().toISOString(),
                modifiedAt: new Date().toISOString(),
              };

              this.emitNewSentMessage(mediaMessage);
              this.addMediaToChatSettings(mediaMessage);
              this.messages.push(mediaMessage);
              const item = this.mapToMediaViewModel(mediaMessage);
              this.sharedMedia.push(item);

              this.scrollToBottom(true);
              this.messageService.sendMessage(mediaMessage).subscribe({
                next: (response: number) => {
                  mediaMessage.id = response;
                  if (this.isGroup) {
                    this.signalrService.sendGroupMessage(this.recipientId, mediaMessage).then(() => { });
                  } else {
                    this.signalrService.sendMessage(this.recipientId, mediaMessage).then(() => { });
                  }
                },
                error: () => { },
                complete: () => {
                  if (index === this.selectedMedia.length - 1) {
                    this.loading = false;
                  }
                },
              });
            }
          },
          error: () => {
            if (index === this.selectedMedia.length - 1) {
              this.loading = false;
            }
          },
        });
      });

      this.selectedMedia = [];
      this.isMediaSelected = false;
    }

    this.scrollToBottom();
  }

  deleteMessage(message: MessageViewModel, i: number) {
    if (message.id > 0) {
      if (!this.canDeleteMessage(message)) {
        this.toastr.warning('You can`t delete messages that are not sent by you');
        return;
      }

      this.messageService.deleteMessage(message.id).subscribe({
        next: (response: boolean) => {
          if (!response) {
            this.toastr.warning('Could not delete message');
            return;
          }
          this.messages.splice(i, 1);
          this.toastr.info('Message deleted successfully');
          if (this.isGroup) {
            this.signalrService.deleteGroupMessage(this.recipientId, message.id).then(() => { });
          } else {
            this.signalrService.deleteMessage(this.recipientId, message.id).then(() => { });
          }
          if (i === this.messages.length) {
            message.hasMedia = false;
            message.content = '*Deleted*';
            this.emitNewSentMessage(message);
          }
        },
        error: () => { }
      });
    }
  }

  setRecipient(withLoading: boolean = true): Promise<void> {
    if (withLoading) {
      this.loading = true;
    }

    if (this.isGroup) {
      return new Promise((resolve, reject) => {
        this.groupService.getGroupDetails(this.recipientId).subscribe({
          next: (model: GroupViewModel) => {
            this.group = model;
            this.recipient = null;
            this.recipientProfilePicture = model.profilePicture || this.defaultAvatar;
            this.loading = false;
            this.cdr.detectChanges();
            resolve();
          },
          error: (err: HttpErrorResponse) => {
            this.loading = false;
            reject(err);
          }
        });
      });
    }

    return new Promise((resolve, reject) => {
      this.userService.getUserDetails(this.recipientId).subscribe({
        next: (model: UserViewModel) => {
          this.recipient = new UserViewModel();
          this.cdr.detectChanges();
          this.recipient = model;
          this.group = null;
          this.recipientProfilePicture = model.profilePicture || this.defaultAvatar;
          resolve();
        },
        error: (err: HttpErrorResponse) => {
          this.loading = false;
          reject(err);
        },
        complete: () => {
          this.loading = false;
          resolve();
        }
      });
    });
  }

  openEditGroupDialog(): void {
    if (!this.isGroup || !this.group) {
      return;
    }
    const dialogRef = this.dialogRefManager.open(EditGroupDialogComponent, {
      width: '540px',
      maxWidth: '95vw',
      data: { groupId: this.group.id, initialTab: 0 }
    });

    dialogRef.afterClosed().subscribe((result: EditGroupDialogResult) => {
      if (!result) {
        return;
      }
      if (result.action === 'left' || result.action === 'deleted') {
        this.groupChanged.emit();
        this.closeChatWindowDesktop();
      } else if (result.action === 'updated') {
        this.setRecipient(false);
        this.groupChanged.emit();
      }
    });
  }

  getSenderDisplayName(message: MessageViewModel): string {
    const full = `${message.senderFirstName || ''} ${message.senderLastName || ''}`.trim();
    if (full) {
      return full;
    }
    if (message.senderUsername) {
      return message.senderUsername;
    }
    const member = this.group?.members?.find(m => m.userId === message.senderId);
    if (member) {
      return `${member.firstName} ${member.lastName}`.trim() || member.username;
    }
    return 'Member';
  }

  getSenderAvatar(message: MessageViewModel): string {
    if (message.senderProfilePicture) {
      return message.senderProfilePicture;
    }
    const member = this.group?.members?.find(m => m.userId === message.senderId);
    return member?.profilePicture || this.defaultAvatar;
  }

  scrollToBottom(forceScroll: boolean = false) {
    if ((forceScroll || !this.fetchingOlderMessages) && this.scrollable) {
      this.showScrollToBottom = false;
      this.scrollable.scrollTo({ bottom: -500, duration: 300 });
      this.cdr.detectChanges();
    }
  }

  scrollToTop() {
    this.scrollable.scrollTo({ top: 0, duration: 300 });
  }

  searchMessage() {
    if (this.searchedMessageId == -1 || this.searchedMessageId == -2) {
      return;
    }
    if (this.searchedMessageId) {
      const messageExists = this.messages.some(msg => msg.id === this.searchedMessageId);
      if (messageExists) {
        this.scrollable.scrollToElement('#searchTag', { top: -10, duration: 300 });
        this.canBlurSearchMessage++;
        setTimeout(() => {
          this.canBlurSearchMessage--;
          if (this.canBlurSearchMessage == 0) {
            this.searchedMessageId = -1;
          }
          this.cdr.detectChanges();
        }, 7000);
      } else {
        if (!this.fetchingOlderMessages) {
          this.fetchMessagesNewerThanMessageId();
        }
      }
    }
  }

  fetchMessagesNewerThanMessageId() {
    this.loadingOlderMessages = true;
    this.fetchingOlderMessages = true;
    if (this.oldestMessageId == -2) {
      this.loadingOlderMessages = false;
      return;
    }

    this.messageService.fetchMessagesNewerThanMessageId(this.searchedMessageId, this.recipientId, this.isGroup).subscribe({
      next: (result: MessagesChatModel) => {
        const fetchedMessages: MessageViewModel[] = result.messages || [];
        this.oldestMessageId = result.oldestMessageId;
        if (!fetchedMessages || fetchedMessages.length === 0) {
          this.noOlderMessages = true;
        }
        this.messages = fetchedMessages;
        const fetchedMedia = fetchedMessages
          .filter(x => x.hasMedia)
          .map(msg => this.mapToMediaViewModel(msg));
        this.sharedMedia = fetchedMedia;
        setTimeout(() => {
          this.loadingOlderMessages = false;
          this.scrollable.scrollToElement('#searchTag', { top: -10, duration: 0 });
        }, 1000);
        this.cdr.detectChanges();
      },
      error: () => {
        setTimeout(() => {
          this.loadingOlderMessages = false;
        }, 1000);
      },
      complete: () => {
        setTimeout(() => {
          this.loadingOlderMessages = false;
        }, 1000);
      }
    });
  }

  toggleSettings() {
    this.showGifSearch = false;
    this.toggleChatSettings.emit();
  }

  emitNewSentMessage(message: MessageViewModel): void {
    const newRecentChat: RecentChatViewModel = {
      id: message.id,
      recipientId: this.recipientId,
      isGroup: this.isGroup,
      groupId: this.isGroup ? this.recipientId : null,
      senderId: this.currentUserId,
      senderFirstName: this.currentUser?.firstName || '',
      senderLastName: this.currentUser?.lastName || '',
      recipientUsername: this.isGroup ? '' : (this.recipient?.username ?? ''),
      recipientFirstName: this.isGroup ? (this.group?.name ?? '') : (this.recipient?.firstName ?? ''),
      recipientLastName: this.isGroup ? '' : (this.recipient?.lastName ?? ''),
      recipientProfilePicture: this.isGroup ? (this.group?.profilePicture || '') : (this.recipient?.profilePicture || ''),
      content: message.content,
      hasMedia: message.hasMedia,
      mediaType: message.media?.fileType || '',
      isSeen: true,
      isSentMessage: true,
      parentMessageId: message.parentMessageId,
      createdAt: message.createdAt ? new Date(message.createdAt) : null,
      modifiedAt: message.modifiedAt ? new Date(message.modifiedAt) : null
    };
    this.newSentChatMessage.emit(newRecentChat);
  }

  addMediaToChatSettings(message: MessageViewModel): void {
    const item = this.mapToMediaViewModel(message);
    this.newSharedMedia.emit(item);
  }

  isContactActive(lastActive: any): boolean {
    if (!lastActive || isNaN(new Date(lastActive).getTime())) {
      return false;
    }

    let date: Date;

    if (typeof lastActive === 'string') {
      if (lastActive.includes('T')) {
        date = new Date(lastActive.endsWith('Z') ? lastActive : lastActive + 'Z');
      } else {
        date = new Date(lastActive + ' UTC');
      }
    } else {
      date = new Date(lastActive);
    }

    if (isNaN(date.getTime())) {
      return null;
    }

    const now = new Date();
    const lastActiveDate = new Date(date);
    const diffInMinutes = Math.floor((now.getTime() - lastActiveDate.getTime()) / (1000 * 60));

    return diffInMinutes < 5;
  }

  isGif(fileType: string | undefined): boolean {
    return fileType === 'image/gif';
  }

  isImage(fileType: string | undefined): boolean {
    return fileType?.startsWith('image') && !this.isGif(fileType) ? true : false;
  }

  isVideo(fileType: string | undefined): boolean {
    return fileType?.startsWith('video') ?? false;
  }

  isAudio(fileType: string | undefined): boolean {
    return fileType?.startsWith('audio') ?? false;
  }

  isFile(fileType: string | undefined): boolean {
    return fileType?.startsWith('application') ?? false;
  }

  getFileName(url: string): string {
    return url.split('/').pop()?.split('?')[0] || 'Unknown File';
  }

  openMediaPreview(msg: MessageViewModel) {
    const media = this.mapToMediaViewModel(msg);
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

  navigateMedia(direction: number) {
    if (!this.selectedMediaFromChat) return;
    const currentIndex = this.sharedMedia.findIndex(
      (m) => m.id === this.selectedMediaFromChat!.id
    );
    const newIndex = currentIndex + direction;

    if (newIndex >= 0 && newIndex < this.sharedMedia.length) {
      this.selectedMediaFromChat = this.sharedMedia[newIndex];
    }
  }

  hasOlderMedia(): boolean {
    if (!this.selectedMediaFromChat) return false;
    const currentIndex = this.sharedMedia.findIndex(
      (m) => m.id === this.selectedMediaFromChat!.id
    );
    return currentIndex > 0;
  }

  hasNewerMedia(): boolean {
    if (!this.selectedMediaFromChat) return false;
    const currentIndex = this.sharedMedia.findIndex(
      (m) => m.id === this.selectedMediaFromChat!.id
    );
    return currentIndex < this.sharedMedia.length - 1;
  }

  onScrollMessages(event: any): void {
    const scrollPosition = event.target.scrollTop;
    const scrollHeight = event.target.scrollHeight;
    const clientHeight = event.target.clientHeight;

    const scrollDirection = scrollPosition > this.prevScrollPosMessages ? ScrollDirection.Down : ScrollDirection.Up;
    this.prevScrollPosMessages = scrollPosition;

    const threshold = 10;
    if (!this.hasInitialized) {
      setTimeout(() => {
        this.hasInitialized = true;
      }, 1000);
      return;
    }
    if (scrollDirection === ScrollDirection.Down && scrollHeight - scrollPosition <= clientHeight + threshold) {
      this.onBottomReached();
    }

    if (scrollDirection === ScrollDirection.Up && scrollPosition <= threshold) {
      this.onTopReached();
    }
  }

  onBottomReached(): void {
    if (this.canLoadMessagesSemaphore) {
      this.canLoadMessagesSemaphore = false;
      setTimeout(() => {
        this.canLoadMessagesSemaphore = true;
      }, 500);
      this.showScrollToBottom = false;
    }
  }

  onTopReached(): void {
    if (this.canLoadMessagesSemaphore) {
      this.canLoadMessagesSemaphore = false;
      setTimeout(() => {
        this.canLoadMessagesSemaphore = true;
      }, 500);
      this.fetchOlderMessages();
    }
  }

  fetchOlderMessages() {
    this.showScrollToBottom = true;
    this.loadingOlderMessages = true;
    this.fetchingOlderMessages = true;
    this.scrollable.scrollToElement('#oldestMessageTag', { top: 10, duration: 0 });
    this.cdr.detectChanges();
    if (this.oldestMessageId == -2) {
      this.loadingOlderMessages = false;
      return;
    }

    this.messageService.fetchOlderMessages(this.oldestMessageId, this.recipientId, this.isGroup).subscribe({
      next: (result: MessagesChatModel) => {
        const fetchedMessages: MessageViewModel[] = result.messages || [];
        this.oldestMessageId = result.oldestMessageId;
        if (!fetchedMessages || fetchedMessages.length === 0) {
          this.noOlderMessages = true;
        }
        this.messages.unshift(...fetchedMessages);
        const fetchedMedia = fetchedMessages
          .filter(x => x.hasMedia)
          .map(msg => this.mapToMediaViewModel(msg));
        this.sharedMedia.unshift(...fetchedMedia);
        setTimeout(() => {
          this.loadingOlderMessages = false;
        }, 1000);
        this.cdr.detectChanges();
      },
      error: () => {
        setTimeout(() => {
          this.loadingOlderMessages = false;
        }, 1000);
      },
      complete: () => {
        setTimeout(() => {
          this.loadingOlderMessages = false;
        }, 1000);
      }
    });
  }

  closeChatWindow() {
    this.closeChatBtnEmitter.emit();
  }

  closeChatWindowDesktop() {
    this.closeChatBtnDesktopEmitter.emit();
  }

  isMoreThanSevenDays(value) {
    let date: Date;

    if (typeof value === 'string') {
      if (value.includes('T')) {
        date = new Date(value.endsWith('Z') ? value : value + 'Z');
      } else {
        date = new Date(value + ' UTC');
      }
    } else {
      date = new Date(value);
    }

    if (isNaN(date.getTime())) {
      return null;
    }

    const now = new Date();
    const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const daysAgo7 = new Date(todayStart);
    daysAgo7.setDate(todayStart.getDate() - 6);

    return date < daysAgo7;
  }

  private focusToInput() {
    if (this.messageInput?.nativeElement) {
      this.messageInput.nativeElement.focus();
    }
  }

  private mapToMediaViewModel(msg: MessageViewModel): MediaViewModel {
    const media = new MediaViewModel();
    media.id = msg.id;
    media.url = msg.media?.url || msg.content;
    media.fileType = msg.media?.fileType || msg.type;
    media.fileSize = msg.media?.fileSize || 0;

    if (this.isGroup) {
      const isSent = msg.senderId === this.currentUserId;
      const member = this.group?.members?.find(m => m.userId === msg.senderId);
      media.sentFromId = msg.senderId;
      media.sentFromFirstName = isSent ? (this.currentUser?.firstName ?? '') : (msg.senderFirstName || member?.firstName || '');
      media.sentFromLastName = isSent ? (this.currentUser?.lastName ?? '') : (msg.senderLastName || member?.lastName || '');
      media.sentFromUsername = isSent ? (this.currentUser?.username ?? '') : (msg.senderUsername || member?.username || '');
      media.sentToId = this.group?.id ?? this.recipientId ?? 0;
      media.sentToFirstName = this.group?.name ?? '';
      media.sentToLastName = '';
      media.sentToUsername = '';
    } else {
      const isSent = msg.senderId === this.currentUserId;
      media.sentFromId = isSent ? (this.currentUser?.id ?? 0) : (this.recipient?.id ?? 0);
      media.sentFromFirstName = isSent ? (this.currentUser?.firstName ?? '') : (this.recipient?.firstName ?? '');
      media.sentFromLastName = isSent ? (this.currentUser?.lastName ?? '') : (this.recipient?.lastName ?? '');
      media.sentFromUsername = isSent ? (this.currentUser?.username ?? '') : (this.recipient?.username ?? '');
      media.sentToId = isSent ? (this.recipient?.id ?? 0) : (this.currentUser?.id ?? 0);
      media.sentToFirstName = isSent ? (this.recipient?.firstName ?? '') : (this.currentUser?.firstName ?? '');
      media.sentToLastName = isSent ? (this.recipient?.lastName ?? '') : (this.currentUser?.lastName ?? '');
      media.sentToUsername = isSent ? (this.recipient?.username ?? '') : (this.currentUser?.username ?? '');
    }

    media.createdAt = new Date(msg.createdAt);
    media.modifiedAt = new Date(msg.modifiedAt);
    return media;
  }
}
