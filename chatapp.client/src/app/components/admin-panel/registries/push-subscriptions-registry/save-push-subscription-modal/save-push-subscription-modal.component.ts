import { ChangeDetectionStrategy, Component, Inject, OnInit } from '@angular/core';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { ToastrService } from 'ngx-toastr';
import { AdminService } from '../../../../../services/admin.service';

@Component({
  changeDetection: ChangeDetectionStrategy.Eager,
  standalone: false,
  selector: 'app-save-push-subscription-modal',
  templateUrl: './save-push-subscription-modal.component.html',
  styleUrls: ['./save-push-subscription-modal.component.css']
})
export class SavePushSubscriptionModalComponent implements OnInit {
  model: any = { userId: null, subscriberId: '' };
  loading = false;
  isEdit = false;

  constructor(
    public dialogRef: MatDialogRef<SavePushSubscriptionModalComponent>,
    @Inject(MAT_DIALOG_DATA) public data: { subscriptionId?: number },
    private adminService: AdminService,
    private toastr: ToastrService
  ) {}

  ngOnInit(): void {
    if (this.data && this.data.subscriptionId) {
      this.isEdit = true;
      this.loading = true;
      this.adminService.getPushSubscriptionById(this.data.subscriptionId).subscribe({
        next: (res) => {
          const item = res.data;
          this.model = {
            id: item.id,
            userId: item.userId,
            subscriberId: item.subscriberId
          };
          this.loading = false;
        },
        error: () => {
          this.toastr.error('Failed to load push subscription details');
          this.loading = false;
        }
      });
    }
  }

  onCancel(): void {
    this.dialogRef.close();
  }

  onSave(): void {
    if (!this.model.userId || !this.model.subscriberId?.trim()) {
      this.toastr.warning('User ID and Subscriber ID are required');
      return;
    }

    this.loading = true;
    const payload = {
      id: this.model.id,
      userId: Number(this.model.userId),
      subscriberId: this.model.subscriberId.trim()
    };

    this.adminService.saveOrUpdatePushSubscription(payload).subscribe({
      next: (res) => {
        this.loading = false;
        if (res.success) {
          this.toastr.success(
            this.isEdit ? 'Push subscription updated successfully' : 'Push subscription added successfully'
          );
          this.dialogRef.close(true);
        } else {
          this.toastr.error(res.message || 'Failed to save push subscription');
        }
      },
      error: (err) => {
        this.loading = false;
        this.toastr.error(err?.error?.message || 'Failed to save push subscription');
      }
    });
  }
}
