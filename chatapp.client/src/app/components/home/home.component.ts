import { ChangeDetectionStrategy, ChangeDetectorRef, Component, inject, OnDestroy, OnInit } from '@angular/core';
import { NavigationStart, Router } from '@angular/router';
import { HttpErrorResponse } from '@angular/common/http';
import { MatDialog } from '@angular/material/dialog';
import { UserService } from '../../services/user.service';
import { UserViewModel } from '../../models/user-view-model';
import { AuthService } from '../../services/auth.service';
import { interval, Subscription } from 'rxjs';
import { SignalRService } from '../../services/signalr.service';
import { PushNotificationService } from '../../services/push-notification.service';
import { ToastrService } from 'ngx-toastr';
import { MessageViewModel } from '../../models/message-view-model';
import { RecentChatViewModel } from '../../models/recent-chat-view-model';
import { MediaViewModel } from '../../models/media-view-model';
import { MediaMatcher } from '@angular/cdk/layout';
import { SelectedChatModel } from '../../models/selected-chat-model';
import { GroupViewModel } from '../../models/group-view-model';
import { CreateGroupDialogComponent } from '../dialogs/create-group-dialog/create-group-dialog.component';

@Component({
  changeDetection: ChangeDetectionStrategy.Eager,
  standalone: false,
  selector: 'app-home',
  templateUrl: './home.component.html',
  styleUrl: './home.component.css'
})
export class HomeComponent implements OnInit, OnDestroy {

  dialog = inject(MatDialog);
  isChatSelected: boolean = false;
  selectedChatRecipientId: number = 0;
  selectedChatIsGroup: boolean = false;
  searchedMessageIdFromSettings: number = 0;
  userId: string = '';
  currentUser: UserViewModel = new UserViewModel();
  isChatSettingsEnabled: boolean = true;
  startChatEvent: boolean = false;
  activeUserId: number = 0;
  recievedChatMessage: RecentChatViewModel = null;
  recievedMediaMessage: MediaViewModel = null;
  groupRefreshEvent: number = 0;
  contactIds: number[] = [];

  lastActiveSubscription: Subscription;
  signalRHealthCheckSub: Subscription;

  showLeftPane: boolean = true;
  showChat: boolean = true;
  showChatSettings: boolean = true;
  mobileQuery: MediaQueryList;
  private _mobileQueryListener: () => void;

  constructor(
    private router: Router,
    private userService: UserService,
    private signalrService: SignalRService,
    private pushNotificationService: PushNotificationService,
    private toastr: ToastrService,
    private authService: AuthService,
    private cdr: ChangeDetectorRef,
    private media: MediaMatcher
  ) {
    this.mobileQuery = media.matchMedia('(max-width: 991px)');
    this._mobileQueryListener = () => cdr.detectChanges();
    this.mobileQuery.addListener(this._mobileQueryListener);
    if (this.mobileQuery.matches) {
      this.showChat = false;
      this.showChatSettings = false;
      this.isChatSettingsEnabled = false;
    }

    let previousState = this.mobileQuery.matches;
    this._mobileQueryListener = () => {
      this.cdr.detectChanges();
      const currentState = this.mobileQuery.matches;
      if (previousState !== currentState) {
        window.location.reload();
      }
      previousState = currentState;
    };

    this.mobileQuery.addEventListener('change', this._mobileQueryListener);

    router.events.subscribe((event: NavigationStart) => {
      if (event.navigationTrigger === 'popstate' && this.mobileQuery.matches) {
        router.navigate(['/home']);
        if (this.showChatSettings) {
          this.closeChatSettings();
        } else if (this.showChat) {
          this.closeChatWindow();
        }
      }
    });
  }

  ngOnInit(): void {
    this.userId = this.authService.getUserId();
    if (this.userId) {
      this.getUserDetails();
      this.getContactIds();
      this.pushNotificationService.initAndSync();
    }
    this.connectSignalR();

    this.updateLastActive();
    this.lastActiveSubscription = interval(60000).subscribe(() => {
      this.updateLastActive();
    });

    this.signalRHealthCheckSub = interval(5000).subscribe(() => {
      this.checkAndReconnectHub();
    });
  }

  getContactIds() {
    this.userService.getContactIds().subscribe({
      next: (response: any) => {
        if (response) {
          this.contactIds = response;
        }
      },
      error: () => { }
    });
  }

  closeChatWindow() {
    this.showChatSettings = false;
    this.searchedMessageIdFromSettings = 0;
    this.isChatSettingsEnabled = false;

    this.showLeftPane = true;
    this.showChat = false;
    this.isChatSelected = false;
    this.selectedChatRecipientId = 0;
    this.selectedChatIsGroup = false;
  }

  closeChatSettings(resetMessage: boolean = true) {
    this.showChat = true;
    this.showLeftPane = false;
    this.showChatSettings = false;
    this.isChatSettingsEnabled = false;
    if (resetMessage) {
      this.searchedMessageIdFromSettings = 0;
    }
  }

  checkAndReconnectHub(): void {
    const connection = this.signalrService.getHubConnection();
    if (!connection || connection.state !== 'Connected') {
      this.signalrService.connect().then(() => {
        console.info('SignalR reconnected (HomeComponent)');
      }).catch(err => console.warn('SignalR reconnection failed:', err));
    }
  }

  ngOnDestroy() {
    this.disconnectSignalR();
    if (this.lastActiveSubscription) {
      this.lastActiveSubscription.unsubscribe();
    }

    if (this.signalRHealthCheckSub) {
      this.signalRHealthCheckSub.unsubscribe();
    }

    if (this.mobileQuery) {
      this.mobileQuery.removeEventListener('change', this._mobileQueryListener);
    }
  }

  connectSignalR() {
    this.signalrService.connect().then(() => {
      const connection = this.signalrService.getHubConnection();
      connection.on('Join', (userId: string, user: UserViewModel) => {
        if (user! && user.id != this.activeUserId) {
          if (this.contactIds.includes(user.id)) {
            this.toastr.info(`${user.firstName} ${user.lastName} (${user.username}) is active`, 'User Online', {
              timeOut: 2000,
              positionClass: 'toast-top-right',
              progressBar: true,
              closeButton: false,
            });
            this.activeUserId = user.id;
          }
        }
      });

      connection.on('ReceiveMessage', (userFromId: number, message: MessageViewModel) => {
        if (message != null) {
          const newRecentChat: RecentChatViewModel = {
            id: message.id,
            recipientId: userFromId,
            isGroup: false,
            groupId: null,
            recipientUsername: '',
            recipientFirstName: '',
            recipientLastName: '',
            recipientProfilePicture: '',
            content: message.content,
            hasMedia: message.hasMedia,
            mediaType: message.media?.fileType || '',
            isSeen: message.isSeen,
            isSentMessage: false,
            parentMessageId: message.parentMessageId,
            createdAt: message.createdAt ? new Date(message.createdAt) : null,
            modifiedAt: message.modifiedAt ? new Date(message.modifiedAt) : null
          };
          this.recievedChatMessage = newRecentChat;
        }
      });

      connection.on('ReceiveGroupMessage', (groupId: number, message: MessageViewModel) => {
        if (message != null && groupId > 0) {
          const newRecentChat: RecentChatViewModel = {
            id: message.id,
            recipientId: groupId,
            isGroup: true,
            groupId: groupId,
            senderId: message.senderId,
            senderFirstName: message.senderFirstName || '',
            senderLastName: message.senderLastName || '',
            recipientUsername: '',
            recipientFirstName: '',
            recipientLastName: '',
            recipientProfilePicture: '',
            content: message.content,
            hasMedia: message.hasMedia,
            mediaType: message.media?.fileType || '',
            isSeen: this.selectedChatIsGroup && this.selectedChatRecipientId === groupId,
            isSentMessage: message.senderId === +this.userId,
            parentMessageId: message.parentMessageId,
            createdAt: message.createdAt ? new Date(message.createdAt) : null,
            modifiedAt: message.modifiedAt ? new Date(message.modifiedAt) : null
          };
          this.recievedChatMessage = newRecentChat;
          this.cdr.detectChanges();
        }
      });

      connection.on('DeletedMessage', (userFromId: number, messageId: number) => {
        if (messageId != null && messageId != 0 && this.recievedChatMessage) {
          if (!this.recievedChatMessage.isGroup && this.recievedChatMessage.id == messageId) {
            const deletedMessage = { ...this.recievedChatMessage };
            deletedMessage.content = '*Deleted*';
            deletedMessage.hasMedia = false;
            this.recievedChatMessage = deletedMessage;
          }
        }
      });

      connection.on('DeletedGroupMessage', (groupId: number, messageId: number) => {
        if (messageId != null && messageId != 0 && this.recievedChatMessage) {
          if (this.recievedChatMessage.isGroup && this.recievedChatMessage.groupId === groupId && this.recievedChatMessage.id === messageId) {
            const deletedMessage = { ...this.recievedChatMessage };
            deletedMessage.content = '*Deleted*';
            deletedMessage.hasMedia = false;
            this.recievedChatMessage = deletedMessage;
          }
        }
      });

      connection.on('GroupUpdated', (groupId: number) => {
        this.groupRefreshEvent++;
        this.cdr.detectChanges();
      });

      connection.on('RemovedFromGroup', (groupId: number) => {
        this.groupRefreshEvent++;
        if (this.selectedChatIsGroup && this.selectedChatRecipientId === groupId) {
          this.toastr.info('You are no longer a member of this group');
          this.handleSelectedChat({ id: -1, isGroup: false });
        }
        this.cdr.detectChanges();
      });

      connection.on('GroupDeleted', (groupId: number) => {
        this.groupRefreshEvent++;
        if (this.selectedChatIsGroup && this.selectedChatRecipientId === groupId) {
          this.toastr.info('This group has been deleted');
          this.handleSelectedChat({ id: -1, isGroup: false });
        }
        this.cdr.detectChanges();
      });
    });
  }

  disconnectSignalR() {
    this.signalrService.disconnect(false);
  }

  getUserDetails() {
    this.userService.getUserDetails(+this.userId).subscribe({
      next: (model: UserViewModel) => {
        this.currentUser = model;
      },
      error: (err: HttpErrorResponse) => { }
    });
  }

  startChat() {
    this.startChatEvent = !this.startChatEvent;
  }

  openCreateGroupDialog() {
    const dialogRef = this.dialog.open(CreateGroupDialogComponent, {
      width: '500px',
      maxWidth: '95vw',
    });

    dialogRef.afterClosed().subscribe((createdGroup: GroupViewModel) => {
      if (createdGroup) {
        this.groupRefreshEvent++;
        this.handleSelectedChat({ id: createdGroup.id, isGroup: true });
      }
    });
  }

  handleSelectedChat(chat: SelectedChatModel) {
    if (!chat || chat.id === -1 || chat.id == null) {
      this.isChatSelected = false;
      this.selectedChatRecipientId = 0;
      this.selectedChatIsGroup = false;
      this.searchedMessageIdFromSettings = 0;
      if (this.mobileQuery.matches) {
        this.showLeftPane = true;
        this.showChat = false;
        this.showChatSettings = false;
      }
    } else {
      this.selectedChatRecipientId = chat.id;
      this.selectedChatIsGroup = !!chat.isGroup;
      this.isChatSelected = true;
      if (this.mobileQuery.matches) {
        this.showLeftPane = false;
        this.showChat = true;
        this.showChatSettings = false;
      }
    }
  }

  handleSearchedMessageId(messageId: number) {
    this.searchedMessageIdFromSettings = messageId;
    if (this.mobileQuery.matches && messageId != -1) {
      this.closeChatSettings(false);
    }
  }

  toggleSettings(): void {
    this.isChatSettingsEnabled = !this.isChatSettingsEnabled;
    if (this.mobileQuery.matches) {
      if (this.isChatSettingsEnabled) {
        this.showChat = false;
        this.showChatSettings = true;
      }
    }
  }

  handleGroupChanged(): void {
    this.groupRefreshEvent++;
    this.cdr.detectChanges();
  }

  updateLeftPaneChats(sentMessageToUpdate: RecentChatViewModel): void {
    this.recievedChatMessage = sentMessageToUpdate;
  }

  updateChatSettings(sharedMediaToAdd: MediaViewModel): void {
    this.recievedMediaMessage = sharedMediaToAdd;
  }

  updateLastActive() {
    this.userService.updateLastActive().subscribe({
      next: () => { },
      error: (err: HttpErrorResponse) => { }
    });
  }

  logout() {
    this.authService.logout();
    this.router.navigate(['/']);
    this.currentUser = new UserViewModel();
  }
}
