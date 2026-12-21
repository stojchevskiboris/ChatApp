import { ChangeDetectionStrategy, ChangeDetectorRef, Component, ElementRef, EventEmitter, inject, Input, OnDestroy, OnInit, Output, SimpleChange, ViewChild } from '@angular/core';
import { AddContactDialogComponent } from '../dialogs/add-contact-dialog/add-contact-dialog.component';
import { CreateGroupDialogComponent } from '../dialogs/create-group-dialog/create-group-dialog.component';
import { MatDialog } from '@angular/material/dialog';
import { UserViewModel } from '../../models/user-view-model';
import { UserService } from '../../services/user.service';
import { GroupService } from '../../services/group.service';
import { interval, Subscription } from 'rxjs';
import { LastActiveModel } from '../../models/last-active-model';
import { ScrollDirection } from '../../models/enums/scroll-direction-enum';
import { RecentChatViewModel } from '../../models/recent-chat-view-model';
import { MessageService } from '../../services/message.service';
import { GroupViewModel } from '../../models/group-view-model';
import { SelectedChatModel } from '../../models/selected-chat-model';
import { GroupRoleEnum, getGroupRoleLabel } from '../../models/enums/group-role-enum';

@Component({
  changeDetection: ChangeDetectionStrategy.Eager,
  standalone: false,
  selector: 'app-left-pane',
  templateUrl: './left-pane.component.html',
  styleUrl: './left-pane.component.css'
})
export class LeftPaneComponent implements OnInit, OnDestroy {

  dialog = inject(MatDialog);
  @ViewChild('searchInput') searchInput: ElementRef;
  searchQuery: string = '';
  @Output() selectedChat = new EventEmitter<SelectedChatModel>();
  @Input() startChat: any;
  @Input() updateActiveContact: number;
  @Input() newChatMessage: RecentChatViewModel;
  @Input() groupRefreshEvent: number = 0;
  @Input() closedChatWindow: number;
  @Input() selectedChatIsGroup: boolean = false;
  selectedChatId: number = null;
  private searchDebounceTimeout: any;

  prevScrollPosMessages = 0;
  prevScrollPosContacts = 0;
  canLoadMessagesSemaphore = true;
  canLoadContactsSemaphore = true;

  chatList: RecentChatViewModel[] = [];
  contactsList: UserViewModel[] = [];
  fetchedContacts: UserViewModel[] = [];
  groupsList: GroupViewModel[] = [];
  fetchedGroups: GroupViewModel[] = [];
  selectedTabIndex: number = 0;

  hasContactsLoaded: boolean = false;
  hasMessagesLoaded: boolean = false;
  hasGroupsLoaded: boolean = false;
  groupRoleEnum = GroupRoleEnum;
  updateLastActiveSubscription: Subscription;

  constructor(
    private userService: UserService,
    private messageService: MessageService,
    private groupService: GroupService,
    private cdr: ChangeDetectorRef
  ) { }

  ngOnInit(): void {
    this.getContacts();
    this.getRecentChats();
    this.getGroups();
    this.updateLastActiveSubscription = interval(60000).subscribe(() => {
      this.updateContactsLastActive();
    });
  }

  ngOnDestroy() {
    if (this.updateLastActiveSubscription) {
      this.updateLastActiveSubscription.unsubscribe();
    }
  }

  ngOnChanges(changes: { [property: string]: SimpleChange }) {
    const chatChange: SimpleChange = changes['startChat'];
    if (chatChange != undefined && !chatChange.firstChange) {
      this.selectedTabIndex = 0;
      this.searchInput.nativeElement.focus();
    }

    const activeContactChange: SimpleChange = changes['updateActiveContact'];
    if (activeContactChange != undefined && !activeContactChange.firstChange) {
      const contact = this.contactsList.find(c => c.id === activeContactChange.currentValue);
      if (contact) {
        contact.lastActive = new Date().toISOString();
        this.cdr.detectChanges();
      }
    }

    const groupRefreshChange: SimpleChange = changes['groupRefreshEvent'];
    if (groupRefreshChange != undefined && !groupRefreshChange.firstChange) {
      this.getGroups();
      this.getRecentChats();
    }

    const recentMessageChange: SimpleChange = changes['newChatMessage'];
    if (recentMessageChange != undefined && !recentMessageChange.firstChange && this.newChatMessage) {
      const incomingIsGroup = !!this.newChatMessage.isGroup;
      const existingChatIndex = this.chatList.findIndex(
        chat => !!chat.isGroup === incomingIsGroup && chat.recipientId === this.newChatMessage.recipientId
      );

      if (existingChatIndex !== -1) {
        const chatToUpdate = this.chatList[existingChatIndex];
        chatToUpdate.id = this.newChatMessage.id;
        chatToUpdate.content = this.newChatMessage.content;
        chatToUpdate.createdAt = this.newChatMessage.createdAt;
        chatToUpdate.isSentMessage = this.newChatMessage.isSentMessage;
        chatToUpdate.mediaType = this.newChatMessage.mediaType;
        chatToUpdate.hasMedia = this.newChatMessage.hasMedia;
        chatToUpdate.senderFirstName = this.newChatMessage.senderFirstName;
        chatToUpdate.senderLastName = this.newChatMessage.senderLastName;
        if (this.selectedChatId === this.newChatMessage.recipientId && this.selectedChatIsGroup === incomingIsGroup) {
          chatToUpdate.isSeen = true;
        } else if (!incomingIsGroup) {
          chatToUpdate.isSeen = false;
        }
      } else if (incomingIsGroup) {
        const existingGroup = this.fetchedGroups.find(g => g.id === this.newChatMessage.recipientId);
        if (existingGroup) {
          const newChat: RecentChatViewModel = {
            ...this.newChatMessage,
            recipientFirstName: existingGroup.name,
            recipientLastName: '',
            recipientProfilePicture: existingGroup.profilePicture || '',
            isSeen: true
          };
          this.chatList.unshift(newChat);
          this.sortChats();
        } else {
          this.groupService.getGroupDetails(this.newChatMessage.recipientId).subscribe({
            next: (group) => {
              const newChat: RecentChatViewModel = {
                ...this.newChatMessage,
                recipientFirstName: group.name,
                recipientLastName: '',
                recipientProfilePicture: group.profilePicture || '',
                isSeen: true
              };
              this.chatList.unshift(newChat);
              this.sortChats();
              this.cdr.detectChanges();
            },
            error: () => { }
          });
        }
      } else {
        this.userService.getUserDetails(this.newChatMessage.recipientId)
          .subscribe(user => {
            const newChat = {
              ...this.newChatMessage,
              recipientFirstName: user.firstName,
              recipientLastName: user.lastName,
              recipientProfilePicture: user.profilePicture
            };
            this.chatList.unshift(newChat);
            this.sortChats();
            this.cdr.detectChanges();
          });
      }
      this.sortChats();
      this.cdr.detectChanges();
    }

    const closedChatWindowChange: SimpleChange = changes['closedChatWindow'];
    if (closedChatWindowChange != undefined && !closedChatWindowChange.firstChange) {
      if (closedChatWindowChange.currentValue == 0) {
        this.selectedChatId = null;
      } else {
        this.selectedChatId = closedChatWindowChange.currentValue;
      }
    }
  }

  // #region ScrollBar Events
  onScrollMessages(event: any): void {
    const scrollPosition = event.target.scrollTop;
    const scrollHeight = event.target.scrollHeight;
    const clientHeight = event.target.clientHeight;

    const scrollDirection = scrollPosition > this.prevScrollPosMessages ? ScrollDirection.Down : ScrollDirection.Up;
    this.prevScrollPosMessages = scrollPosition;

    const threshold = 10;

    if (scrollDirection === ScrollDirection.Down && scrollHeight - scrollPosition <= clientHeight + threshold) {
      this.onBottomReached(1);
    }

    if (scrollDirection === ScrollDirection.Up && scrollPosition <= threshold) {
      this.onTopReached(1);
    }
  }

  onScrollContacts(event: any): void {
    const scrollPosition = event.target.scrollTop;
    const scrollHeight = event.target.scrollHeight;
    const clientHeight = event.target.clientHeight;

    const scrollDirection = scrollPosition > this.prevScrollPosContacts ? ScrollDirection.Down : ScrollDirection.Up;
    this.prevScrollPosContacts = scrollPosition;

    const threshold = 10;

    if (scrollDirection === ScrollDirection.Down && scrollHeight - scrollPosition <= clientHeight + threshold) {
      this.onBottomReached(2);
    }

    if (scrollDirection === ScrollDirection.Up && scrollPosition <= threshold) {
      this.onTopReached(2);
    }
  }

  onBottomReached(tab: number): void {
    if (tab === 1 && this.canLoadMessagesSemaphore) {
      this.canLoadMessagesSemaphore = false;
      setTimeout(() => {
        this.canLoadMessagesSemaphore = true;
      }, 500);
    } else if (tab === 2 && this.canLoadContactsSemaphore) {
      this.canLoadContactsSemaphore = false;
      setTimeout(() => {
        this.canLoadContactsSemaphore = true;
      }, 500);
    }
  }

  onTopReached(tab: number): void {
  }
  // #endregion

  openChatFromMessages(message: RecentChatViewModel) {
    message.isSeen = true;
    if (!message.isSentMessage && !message.isGroup) {
      this.messageService.setMessageSeen(message.id).subscribe(() => { });
    }
    this.openChat(message.recipientId, !!message.isGroup);
  }

  openChat(recipientId: number, isGroup: boolean = false) {
    this.selectedChat.emit({ id: recipientId, isGroup });
    this.selectedChatId = recipientId;
    this.selectedChatIsGroup = isGroup;
  }

  openGroupChat(group: GroupViewModel) {
    this.openChat(group.id, true);
  }

  handleSelectedChat(event: number) {
    if (event == -1) {
      this.selectedChatId = null;
      this.selectedChatIsGroup = false;
    }
    this.selectedChat.emit({ id: event, isGroup: false });
  }

  handleGroupCreated(group: GroupViewModel) {
    this.getGroups();
    if (group?.id) {
      this.selectedTabIndex = 2;
      this.openChat(group.id, true);
    }
  }

  goToContactsTab() {
    this.selectedTabIndex = 1;
  }

  addContacts() {
    const dialogRef = this.dialog.open(AddContactDialogComponent, {
      width: '90%',
    });

    dialogRef.afterClosed().subscribe(() => {
      this.getContacts();
    });
  }

  createGroup() {
    const dialogRef = this.dialog.open(CreateGroupDialogComponent, {
      width: '500px',
      maxWidth: '95vw',
    });

    dialogRef.afterClosed().subscribe((createdGroup: GroupViewModel) => {
      if (createdGroup) {
        this.handleGroupCreated(createdGroup);
      }
    });
  }

  getRoleLabel(role: number | null | undefined): string {
    return getGroupRoleLabel(role);
  }

  getRecentChats() {
    let setFlag: boolean = true;
    setTimeout(() => {
      if (setFlag) {
        this.hasMessagesLoaded = false;
      }
    }, 200);
    this.messageService.getRecentChats(this.searchQuery).subscribe({
      next: (model: RecentChatViewModel[]) => {
        setFlag = false;
        this.chatList = model || [];
        this.hasMessagesLoaded = true;
      },
      error: () => {
        setFlag = false;
        this.hasMessagesLoaded = true;
      },
      complete: () => {
        setFlag = false;
        this.hasMessagesLoaded = true;
      }
    });
  }

  getContacts() {
    let setFlag: boolean = true;
    setTimeout(() => {
      if (setFlag) {
        this.hasContactsLoaded = false;
      }
    }, 200);
    this.userService.getContacts().subscribe({
      next: (model: UserViewModel[]) => {
        setFlag = false;
        this.contactsList = model || [];
        this.fetchedContacts = this.contactsList;
        this.hasContactsLoaded = true;
      },
      error: () => {
        setFlag = false;
        this.hasContactsLoaded = true;
      },
      complete: () => {
        setFlag = false;
        this.hasContactsLoaded = true;
      }
    });
  }

  getGroups() {
    let setFlag: boolean = true;
    setTimeout(() => {
      if (setFlag) {
        this.hasGroupsLoaded = false;
      }
    }, 200);
    this.groupService.getMyGroups().subscribe({
      next: (groups: GroupViewModel[]) => {
        setFlag = false;
        this.fetchedGroups = groups || [];
        this.applyGroupSearchFilter();
        this.hasGroupsLoaded = true;
        this.cdr.detectChanges();
      },
      error: () => {
        setFlag = false;
        this.hasGroupsLoaded = true;
      },
      complete: () => {
        setFlag = false;
        this.hasGroupsLoaded = true;
      }
    });
  }

  private applyGroupSearchFilter(): void {
    if (!this.searchQuery.trim()) {
      this.groupsList = [...this.fetchedGroups];
      return;
    }
    const queryWords = this.searchQuery.trim().toLowerCase().split(/\s+/);
    this.groupsList = this.fetchedGroups.filter(group => {
      const text = `${group.name} ${group.description || ''}`.toLowerCase();
      return queryWords.every(word => text.includes(word));
    });
  }

  updateContactsLastActive(): void {
    this.userService.updateContactsLastActive().subscribe({
      next: (response: LastActiveModel[]) => {
        const updatedList = this.contactsList.map(contact => {
          const updatedContact = response.find(c => c.id === contact.id);
          if (updatedContact) {
            return { ...contact, lastActive: updatedContact.lastActive };
          }
          return contact;
        });
        this.contactsList = [...updatedList];
      },
      error: () => { }
    });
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

  getMediaType(fileType: string): string {
    return fileType?.startsWith('image/gif') ? 'a GIF' :
      fileType?.startsWith('image') ? 'an image' :
        fileType?.startsWith('video') ? 'a video' :
          fileType?.startsWith('audio') ? 'an audio' :
            fileType?.startsWith('application') ? 'a file' :
              'a message';
  }

  onSearch(debounce: boolean = false) {
    if (debounce) {
      clearTimeout(this.searchDebounceTimeout);
      this.searchDebounceTimeout = setTimeout(() => this.onSearch(false), 500);
      return;
    }

    this.getRecentChats();
    this.applyGroupSearchFilter();

    if (!this.searchQuery) {
      this.getContacts();
      return;
    }

    const queryWords = this.searchQuery.trim().toLowerCase().split(/\s+/);

    this.contactsList = this.fetchedContacts.filter(contact => {
      const fullName = `${contact.firstName} ${contact.lastName} ${contact.username}`.trim().toLowerCase();
      return queryWords.every(word => fullName.includes(word));
    });
  }

  private sortChats() {
    this.chatList = this.chatList.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  }
}
