import { Injectable, NgZone } from '@angular/core';
import { MatDialog } from '@angular/material/dialog';
import { ToastrService } from 'ngx-toastr';
import { DataService } from './data.service';
import { environment } from '../../environments/environment';
import { EnableNotificationsDialogComponent } from '../components/dialogs/enable-notifications-dialog/enable-notifications-dialog.component';

declare global {
  interface Window {
    pushalertbyiw?: any[];
    PushAlertCo?: {
      subs_id?: string;
      forceSubscribe?: () => void;
      triggerMe?: () => void;
    };
  }
}

@Injectable({
  providedIn: 'root'
})
export class PushNotificationService {
  private hasSubscriptionEndpoint = '/Users/HasPushSubscription';
  private registerEndpoint = '/Users/RegisterPushSubscription';
  private removeEndpoint = '/Users/RemovePushSubscription';
  private initialized = false;
  private pushAlertReady = false;
  private lastSyncedKey: string | null = null;
  private currentSubscriberId: string | null = null;
  private hasDbSubscription: boolean | null = null;
  private hasPromptedThisSession = false;
  private userAcceptedPrompt = false;

  constructor(
    private dataService: DataService,
    private ngZone: NgZone,
    private dialog: MatDialog,
    private toastr: ToastrService
  ) {}

  initAndSync(): void {
    this.ensurePushAlertListeners();
    this.checkDbSubscriptionAndSync();
  }

  getCurrentSubscriberId(): string | null {
    const subsId = window.PushAlertCo?.subs_id || this.currentSubscriberId;
    return subsId && subsId.trim() ? subsId.trim() : null;
  }

  unregisterCurrentDevice(token: string | null): void {
    const subscriberId = this.getCurrentSubscriberId();
    this.lastSyncedKey = null;
    this.hasDbSubscription = null;
    this.hasPromptedThisSession = false;
    this.userAcceptedPrompt = false;

    if (!subscriberId || !token) {
      return;
    }

    try {
      fetch(`${environment.apiUrl}${this.removeEndpoint}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({ subscriberId }),
        keepalive: true
      }).catch(() => {});
    } catch {
      // Ignore cleanup errors on logout
    }
  }

  private ensurePushAlertListeners(): void {
    if (this.initialized) {
      return;
    }
    this.initialized = true;

    window.pushalertbyiw = window.pushalertbyiw || [];

    window.pushalertbyiw.push([
      'onReady',
      () => {
        this.ngZone.run(() => {
          this.pushAlertReady = true;
          const subsId = this.getCurrentSubscriberId();

          if (this.hasDbSubscription === true && subsId) {
            this.syncSubscriberId(subsId);
          } else if (this.userAcceptedPrompt && subsId) {
            this.syncSubscriberId(subsId, true);
          } else if (this.hasDbSubscription === false) {
            this.handleMissingDbSubscription();
          }
        });
      }
    ]);

    window.pushalertbyiw.push([
      'onSuccess',
      (result: any) => {
        this.ngZone.run(() => {
          const subsId =
            typeof result === 'string'
              ? result
              : result?.subscriber_id || result?.subs_id || this.getCurrentSubscriberId();
          if (!subsId) {
            return;
          }

          this.currentSubscriberId = subsId.trim();
          const alreadySubscribed = typeof result === 'object' && result?.alreadySubscribed === true;

          if (!alreadySubscribed) {
            this.userAcceptedPrompt = true;
            this.syncSubscriberId(subsId, false);
          } else if (this.hasDbSubscription === true || this.userAcceptedPrompt) {
            this.syncSubscriberId(subsId, this.userAcceptedPrompt);
          } else if (this.hasDbSubscription === false) {
            this.handleMissingDbSubscription();
          }
        });
      }
    ]);
  }

  private checkDbSubscriptionAndSync(): void {
    const token = localStorage.getItem('token');
    const userId = localStorage.getItem('userId');
    if (!token || !userId) {
      return;
    }

    this.dataService.get<boolean>(this.hasSubscriptionEndpoint).subscribe({
      next: (hasSubscription: boolean) => {
        this.hasDbSubscription = !!hasSubscription;

        if (this.hasDbSubscription) {
          const existingSubsId = this.getCurrentSubscriberId();
          if (existingSubsId) {
            this.syncSubscriberId(existingSubsId);
          }
        } else {
          this.handleMissingDbSubscription();
        }
      },
      error: () => {
        const existingSubsId = this.getCurrentSubscriberId();
        if (existingSubsId) {
          this.syncSubscriberId(existingSubsId);
        }
      }
    });
  }

  private handleMissingDbSubscription(): void {
    if (this.hasPromptedThisSession) {
      return;
    }

    if (typeof Notification === 'undefined') {
      return;
    }

    if (Notification.permission === 'granted') {
      this.hasPromptedThisSession = true;
      const dialogRef = this.dialog.open(EnableNotificationsDialogComponent, {
        width: '400px'
      });

      dialogRef.afterClosed().subscribe((accepted: boolean) => {
        if (!accepted) {
          return;
        }

        this.userAcceptedPrompt = true;
        const subsId = this.getCurrentSubscriberId();
        if (subsId) {
          this.syncSubscriberId(subsId, true);
        } else {
          this.triggerPushAlertPrompt();
        }
      });
    } else if (Notification.permission === 'default') {
      if (this.pushAlertReady || window.PushAlertCo) {
        this.hasPromptedThisSession = true;
        this.triggerPushAlertPrompt();
      }
    }
  }

  private triggerPushAlertPrompt(): void {
    try {
      if (window.PushAlertCo && typeof window.PushAlertCo.forceSubscribe === 'function') {
        window.PushAlertCo.forceSubscribe();
      } else {
        window.pushalertbyiw = window.pushalertbyiw || [];
        window.pushalertbyiw.push(['forceSubscribe']);
      }
    } catch {
      // Ignore if PushAlert script is blocked or unavailable
    }
  }

  private syncSubscriberId(subscriberId: string, showToast: boolean = false): void {
    const trimmedId = subscriberId.trim();
    if (!trimmedId) {
      return;
    }

    this.currentSubscriberId = trimmedId;

    const token = localStorage.getItem('token');
    const userId = localStorage.getItem('userId');
    if (!token || !userId) {
      return;
    }

    const syncKey = `${userId}:${trimmedId}`;
    if (this.lastSyncedKey === syncKey) {
      return;
    }

    this.dataService
      .post<boolean>(this.registerEndpoint, { subscriberId: trimmedId })
      .subscribe({
        next: () => {
          this.lastSyncedKey = syncKey;
          this.hasDbSubscription = true;
          if (showToast) {
            this.toastr.success('Push notifications enabled');
          }
        },
        error: () => {
          if (showToast) {
            this.toastr.error('Failed to enable push notifications');
          }
        }
      });
  }
}
