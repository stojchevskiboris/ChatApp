import { ChangeDetectionStrategy, Component, inject, OnDestroy, OnInit } from '@angular/core';
import { AddContactDialogComponent } from '../dialogs/add-contact-dialog/add-contact-dialog.component';
import { CreateGroupDialogComponent } from '../dialogs/create-group-dialog/create-group-dialog.component';
import { EditGroupDialogComponent, EditGroupDialogResult } from '../dialogs/edit-group-dialog/edit-group-dialog.component';
import { MatDialog } from '@angular/material/dialog';
import { RequestService } from '../../services/request.service';
import { ToastrService } from 'ngx-toastr';
import { RequestStatusEnum } from '../../models/enums/request-status-enum';
import { RequestDetailsModel } from '../../models/request-details-model';
import { UserViewModel } from '../../models/user-view-model';
import { UserService } from '../../services/user.service';
import { GroupService } from '../../services/group.service';
import { GroupViewModel } from '../../models/group-view-model';
import { GroupRoleEnum, getGroupRoleLabel } from '../../models/enums/group-role-enum';
import { RemoveContactDialogComponent } from '../dialogs/remove-contact-dialog/remove-contact-dialog.component';
import { SignalRService } from '../../services/signalr.service';
import { AuthService } from '../../services/auth.service';

@Component({
  changeDetection: ChangeDetectionStrategy.Eager,
  standalone: false,
  selector: 'app-contacts',
  templateUrl: './contacts.component.html',
  styleUrls: ['./contacts.component.css'],
})
export class ContactsComponent implements OnInit, OnDestroy {

  dialog = inject(MatDialog);
  showArchivedRequests: boolean = false;
  currentUserId: number = null;
  requestStatusEnum: typeof RequestStatusEnum = RequestStatusEnum;
  groupRoleEnum = GroupRoleEnum;
  loading: boolean = false;
  hasContactsLoaded: boolean = false;
  hasGroupsLoaded: boolean = false;
  hasRequests: boolean = false;
  requestsCount: number = 0;

  contacts: UserViewModel[] = [];
  groups: GroupViewModel[] = [];
  requests: RequestDetailsModel[] = [];
  archivedRequests: RequestDetailsModel[] = [];
  archivedRequestsSentFromCurrent: RequestDetailsModel[] = [];
  archivedRequestsSentToCurrent: RequestDetailsModel[] = [];

  private readonly onGroupEvent = () => {
    this.getGroups();
  };

  constructor(
    private authService: AuthService,
    private userService: UserService,
    private requestService: RequestService,
    private groupService: GroupService,
    private toastr: ToastrService,
    private signalrService: SignalRService
  ) {
    this.currentUserId = +this.authService.getUserId();
  }

  ngOnInit(): void {
    this.loadData();
    this.connectSignalR();
  }

  ngOnDestroy(): void {
    const connection = this.signalrService.getHubConnection();
    if (connection) {
      connection.off('GroupUpdated', this.onGroupEvent);
      connection.off('RemovedFromGroup', this.onGroupEvent);
      connection.off('GroupDeleted', this.onGroupEvent);
    }
  }

  loadData() {
    this.getContacts();
    this.getGroups();
    this.getPendingRequests();
    this.getArchivedRequests();
    this.getRequestsCount();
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
        this.contacts = model;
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
        this.groups = groups || [];
        this.hasGroupsLoaded = true;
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

  getPendingRequests() {
    this.requestService.getPendingRequests().subscribe({
      next: (model: RequestDetailsModel[]) => {
        this.requests = model;
      },
      error: () => { }
    });
  }

  getArchivedRequests() {
    this.requestService.getArchivedRequests().subscribe({
      next: (model: RequestDetailsModel[]) => {
        this.archivedRequests = model;
        if (this.archivedRequests.length > 0) {
          this.archivedRequestsSentFromCurrent = this.archivedRequests
            .filter(x => x.userFrom.id == this.currentUserId);

          this.archivedRequestsSentToCurrent = this.archivedRequests
            .filter(x => x.userTo.id == this.currentUserId);
        }
      },
      error: () => {
        this.toastr.warning('An unexpected error has occurred');
      }
    });
  }

  getRequestsCount() {
    this.requestService.getRequestsCount().subscribe({
      next: (count: number) => {
        this.requestsCount = count;
        this.hasRequests = count > 0;
      },
      error: () => { }
    });
  }

  connectSignalR() {
    this.signalrService.connect().then(() => {
      const connection = this.signalrService.getHubConnection();
      if (connection) {
        connection.on('GroupUpdated', this.onGroupEvent);
        connection.on('RemovedFromGroup', this.onGroupEvent);
        connection.on('GroupDeleted', this.onGroupEvent);
      }
    });
  }

  addContacts() {
    const dialogRef = this.dialog.open(AddContactDialogComponent, {
      width: '90%',
    });

    dialogRef.afterClosed().subscribe(() => {
      this.loadData();
    });
  }

  createGroup() {
    const dialogRef = this.dialog.open(CreateGroupDialogComponent, {
      width: '500px',
      maxWidth: '95vw',
    });

    dialogRef.afterClosed().subscribe((createdGroup: GroupViewModel) => {
      if (createdGroup) {
        this.getGroups();
      }
    });
  }

  manageGroup(group: GroupViewModel, initialTab: number = 0) {
    const dialogRef = this.dialog.open(EditGroupDialogComponent, {
      width: '540px',
      maxWidth: '95vw',
      data: { groupId: group.id, initialTab }
    });

    dialogRef.afterClosed().subscribe((result: EditGroupDialogResult) => {
      if (result) {
        this.getGroups();
      }
    });
  }

  getRoleLabel(role: number | null | undefined): string {
    return getGroupRoleLabel(role);
  }

  removeContact(contact: UserViewModel): void {
    const dialogRef = this.dialog.open(RemoveContactDialogComponent, {
      data: { contact },
      width: '50%',
    });

    dialogRef.afterClosed().subscribe(result => {
      if (!!result) {
        this.loading = true;
        this.userService.removeContact(contact.id).subscribe({
          next: (response: any) => {
            if (response) {
              this.contacts = this.contacts.filter(c => c.id !== contact.id);
              this.toastr.info('Succesfully removed contact');
            } else {
              this.toastr.warning('An unexpected error has occurred');
            }
            this.loading = false;
          },
          error: () => {
            this.toastr.warning('An unexpected error has occurred');
            this.loading = false;
          },
          complete: () => {
            this.loading = false;
          }
        });
      }
    });
  }

  acceptRequest(requestId: number): void {
    if (requestId == 0) {
      this.toastr.warning('An unexpected error has occurred');
      return;
    }

    this.loading = true;
    this.requestService.acceptRequest(requestId)
      .subscribe({
        next: (response: any) => {
          if (response) {
            this.toastr.info('Request accepted');
            this.loadData();
          } else {
            this.toastr.warning('An unexpected error has occurred');
          }
          this.loading = false;
        },
        error: () => {
          this.toastr.warning('An unexpected error has occurred');
          this.loading = false;
        },
        complete: () => {
          this.loading = false;
        }
      });
  }

  rejectRequest(requestId: number): void {
    if (requestId == 0) {
      this.toastr.warning('An unexpected error has occurred');
      return;
    }

    this.loading = true;
    this.requestService.rejectRequest(requestId)
      .subscribe({
        next: (response: any) => {
          if (response) {
            this.toastr.info('Request rejected');
            this.loadData();
          } else {
            this.toastr.warning('An unexpected error has occurred');
          }
          this.loading = false;
        },
        error: () => {
          this.toastr.warning('An unexpected error has occurred');
          this.loading = false;
        },
        complete: () => {
          this.loading = false;
        }
      });
  }

  cancelRequest(userId): void {
    this.loading = true;
    this.requestService.cancelRequest(userId)
      .subscribe({
        next: () => {
          this.loading = false;
        },
        error: () => {
          this.loading = false;
        },
        complete: () => {
          this.loading = false;
          this.loadData();
        }
      });
  }

  toggleArchivedRequests(): void {
    this.loadData();
    this.showArchivedRequests = !this.showArchivedRequests;
  }

  changeActiveTab() {
    this.loadData();
    this.showArchivedRequests = false;
  }

  getRequestStatus(requestStatusId: number): string {
    return RequestStatusEnum[requestStatusId];
  }
}
