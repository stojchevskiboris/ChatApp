import { ChangeDetectionStrategy, Component, inject, OnInit, ViewChild } from '@angular/core';
import { MatPaginator, PageEvent } from '@angular/material/paginator';
import { MatDialog } from '@angular/material/dialog';
import { ToastrService } from 'ngx-toastr';
import { AdminService } from '../../../../services/admin.service';
import { PagedResultModel } from '../../../../models/paged-result-model';
import { UserPushSubscriptionSearchModel } from '../../../../models/user-push-subscription-search-model';
import { UserPushSubscriptionViewModel } from '../../../../models/user-push-subscription-view-model';
import { RemoveItemDialogComponent } from '../../../shared/remove-item-dialog';
import { SavePushSubscriptionModalComponent } from './save-push-subscription-modal/save-push-subscription-modal.component';

@Component({
  changeDetection: ChangeDetectionStrategy.Eager,
  standalone: false,
  selector: 'app-push-subscriptions-registry',
  templateUrl: './push-subscriptions-registry.component.html',
  styleUrl: './push-subscriptions-registry.component.css'
})
export class PushSubscriptionsRegistryComponent implements OnInit {
  searchModel: UserPushSubscriptionSearchModel = {
    page: 0,
    size: 10,
    sortColumn: 'id',
    sortDirection: 'ASC'
  };

  loading: boolean = false;
  dialog = inject(MatDialog);
  isAsc: boolean = true;
  pagedResult: PagedResultModel<UserPushSubscriptionViewModel>;
  @ViewChild(MatPaginator) paginator: MatPaginator;

  constructor(
    private adminService: AdminService,
    private toastr: ToastrService
  ) {}

  ngOnInit(): void {
    this.search();
  }

  search(): void {
    this.loading = true;
    this.adminService.searchPushSubscriptions(this.searchModel).subscribe({
      next: (result) => {
        this.loading = false;
        this.pagedResult = result.data;
      },
      error: () => {
        this.loading = false;
        this.toastr.warning('An unexpected error has occurred');
      }
    });
  }

  pageChanged(event: PageEvent): void {
    this.searchModel.page = event.pageIndex;
    this.searchModel.size = event.pageSize;
    this.search();
  }

  setSort(column: string): void {
    if (this.searchModel.sortColumn === column) {
      this.searchModel.sortDirection = this.searchModel.sortDirection === 'ASC' ? 'DESC' : 'ASC';
    } else {
      this.searchModel.sortColumn = column;
      this.searchModel.sortDirection = 'ASC';
    }
    this.isAsc = this.searchModel.sortDirection === 'ASC';
    this.searchModel.page = 0;
    if (this.paginator) {
      this.paginator.firstPage();
    }
    this.search();
  }

  resetFilters(): void {
    this.searchModel = {
      page: 0,
      size: 10,
      sortColumn: 'id',
      sortDirection: 'ASC'
    };
    this.isAsc = true;
    if (this.paginator) {
      this.paginator.firstPage();
    }
    this.search();
  }

  addSubscription(): void {
    const dialogRef = this.dialog.open(SavePushSubscriptionModalComponent, {
      width: '450px',
      data: {}
    });
    dialogRef.afterClosed().subscribe(result => {
      if (result) {
        this.search();
      }
    });
  }

  editSubscription(id: number): void {
    const dialogRef = this.dialog.open(SavePushSubscriptionModalComponent, {
      width: '450px',
      data: { subscriptionId: id }
    });
    dialogRef.afterClosed().subscribe(result => {
      if (result) {
        this.search();
      }
    });
  }

  deleteSubscription(id: number): void {
    const dialogRef = this.dialog.open(RemoveItemDialogComponent, { width: '50%' });
    dialogRef.afterClosed().subscribe(result => {
      if (!!result) {
        this.loading = true;
        this.adminService.deletePushSubscription(id).subscribe({
          next: () => {
            this.loading = false;
            this.toastr.info('Push subscription deleted successfully');
            this.search();
          },
          error: () => {
            this.loading = false;
            this.toastr.error('Failed to delete push subscription');
          }
        });
      }
    });
  }
}
