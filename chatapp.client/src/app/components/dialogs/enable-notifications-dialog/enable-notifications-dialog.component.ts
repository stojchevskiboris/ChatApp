import { ChangeDetectionStrategy, Component } from '@angular/core';
import { MatDialogRef } from '@angular/material/dialog';

@Component({
  changeDetection: ChangeDetectionStrategy.Eager,
  standalone: false,
  selector: 'app-enable-notifications-dialog',
  templateUrl: './enable-notifications-dialog.component.html',
  styleUrl: './enable-notifications-dialog.component.css'
})
export class EnableNotificationsDialogComponent {
  constructor(
    private dialogRef: MatDialogRef<EnableNotificationsDialogComponent>
  ) {}

  respond(accept: boolean): void {
    this.dialogRef.close(accept);
  }
}
