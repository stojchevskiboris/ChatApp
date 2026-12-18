import { Injectable, NgZone } from '@angular/core';
import { MatDialog } from '@angular/material/dialog';
import { ToastrService } from 'ngx-toastr';
import { Observable, Subject, of } from 'rxjs';
import { catchError, map, tap } from 'rxjs/operators';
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
      unsubscribe?: () => void;
    };
  }
}

export type BrowserNotificationPermission = NotificationPermission | 'unsupported';

@Injectable({
  providedIn: 'root'
})
export class PushNotificationService {
  static readonly DISMISS_STORAGE_PREFIX = 'pushPromptDismissedUntil_';
  private readonly dismissDurationMs = 24 * 60 * 60 * 1000;

  private hasSubscriptionEndpoint = '/Users/HasPushSubscription';
  private registerEndpoint = '/Users/RegisterPushSubscription';
  private removeEndpoint = '/Users/RemovePushSubscription';
  private removeAllEndpoint = '/Users/RemoveAllPushSubscriptions';

  private initialized = false;
  private pushAlertReady = false;
  private lastSyncedKey: string | null = null;
  private currentSubscriberId: string | null = null;
  private hasDbSubscription: boolean | null = null;
  private hasPromptedThisSession = false;
  private userAcceptedPrompt = false;

  private statusChangedSubject = new Subject<void>();
  statusChanged$ = this.statusChangedSubject.asObservable();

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

  getBrowserPermission(): BrowserNotificationPermission {
    if (typeof Notification === 'undefined') {
      return 'unsupported';
    }
    return Notification.permission;
  }

  getCurrentSubscriberId(): string | null {
    const subsId = window.PushAlertCo?.subs_id || this.currentSubscriberId;
    return subsId && subsId.trim() ? subsId.trim() : null;
  }

  hasAccountSubscription(): Observable<boolean> {
    this.ensurePushAlertListeners();
    const token = localStorage.getItem('token');
    if (!token) {
      return of(false);
    }

    return this.dataService.get<boolean>(this.hasSubscriptionEndpoint).pipe(
      map((res) => !!res),
      tap((hasSub) => {
        this.hasDbSubscription = hasSub;
      }),
      catchError(() => of(false))
    );
  }

  isPromptSnoozed(): boolean {
    return this.getPromptSnoozeUntil() !== null;
  }

  getPromptSnoozeUntil(): Date | null {
    const key = this.getDismissStorageKey();
    if (!key) {
      return null;
    }

    const raw = localStorage.getItem(key);
    if (!raw) {
      return null;
    }

    const timestamp = Number(raw);
    if (Number.isNaN(timestamp) || Date.now() >= timestamp) {
      localStorage.removeItem(key);
      return null;
    }

    return new Date(timestamp);
  }

  snoozePromptFor24Hours(): void {
    const key = this.getDismissStorageKey();
    if (!key) {
      return;
    }

    const expiresAt = Date.now() + this.dismissDurationMs;
    localStorage.setItem(key, String(expiresAt));
    this.statusChangedSubject.next();
  }

  clearPromptSnooze(): void {
    const key = this.getDismissStorageKey();
    if (key) {
      localStorage.removeItem(key);
    }
    this.hasPromptedThisSession = false;
    this.statusChangedSubject.next();
  }

  async requestBrowserPermission(): Promise<BrowserNotificationPermission> {
    if (typeof Notification === 'undefined') {
      return 'unsupported';
    }

    try {
      const permission = await Notification.requestPermission();
      if (permission === 'granted') {
        this.clearPromptSnooze();
        this.userAcceptedPrompt = true;
        const subsId = this.getCurrentSubscriberId();
        if (subsId) {
          this.syncSubscriberId(subsId, true);
        } else {
          this.triggerPushAlertPrompt();
        }
      }
      this.statusChangedSubject.next();
      return permission;
    } catch {
      return this.getBrowserPermission();
    }
  }

  enableNotifications(): Observable<boolean> {
    this.ensurePushAlertListeners();
    this.clearPromptSnooze();
    this.userAcceptedPrompt = true;

    const permission = this.getBrowserPermission();
    if (permission === 'unsupported') {
      this.toastr.warning('Push notifications are not supported by this browser');
      return of(false);
    }

    if (permission === 'denied') {
      this.triggerPushAlertPrompt();
      this.toastr.warning('Browser notifications are blocked. Allow them in your browser site settings first.');
      return of(false);
    }

    const subsId = this.getCurrentSubscriberId();
    if (permission === 'granted' && subsId) {
      return this.dataService.post<boolean>(this.registerEndpoint, { subscriberId: subsId }).pipe(
        map(() => true),
        tap(() => {
          const userId = localStorage.getItem('userId');
          if (userId) {
            this.lastSyncedKey = `${userId}:${subsId}`;
          }
          this.hasDbSubscription = true;
          this.toastr.success('Push notifications enabled for this device');
          this.statusChangedSubject.next();
        }),
        catchError(() => {
          this.toastr.error('Failed to enable push notifications');
          return of(false);
        })
      );
    }

    this.triggerPushAlertPrompt();
    this.toastr.info('Please accept the browser notification prompt to finish enabling push alerts');
    return of(false);
  }

  disableCurrentDevice(): Observable<boolean> {
    const subsId = this.getCurrentSubscriberId();
    this.lastSyncedKey = null;
    this.userAcceptedPrompt = false;
    this.snoozePromptFor24Hours();

    if (!subsId) {
      return this.disableAllDevices();
    }

    return this.dataService.post<boolean>(this.removeEndpoint, { subscriberId: subsId }).pipe(
      map(() => true),
      tap(() => {
        this.hasDbSubscription = false;
        this.toastr.info('Push notifications disabled for this device');
        this.statusChangedSubject.next();
      }),
      catchError(() => {
        this.toastr.error('Failed to disable push notifications');
        return of(false);
      })
    );
  }

  disableAllDevices(): Observable<boolean> {
    this.lastSyncedKey = null;
    this.userAcceptedPrompt = false;
    this.snoozePromptFor24Hours();

    return this.dataService.post<boolean>(this.removeAllEndpoint, {}).pipe(
      map(() => true),
      tap(() => {
        this.hasDbSubscription = false;
        this.toastr.info('Push notifications disabled on all devices');
        this.statusChangedSubject.next();
      }),
      catchError(() => {
        this.toastr.error('Failed to disable push notifications');
        return of(false);
      })
    );
  }

  triggerPushAlertPrompt(): void {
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

  private getDismissStorageKey(): string | null {
    const userId = localStorage.getItem('userId');
    if (!userId) {
      return null;
    }
    return `${PushNotificationService.DISMISS_STORAGE_PREFIX}${userId}`;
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

          this.statusChangedSubject.next();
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
            this.clearPromptSnooze();
            this.userAcceptedPrompt = true;
            this.syncSubscriberId(subsId, true);
          } else if (this.hasDbSubscription === true || this.userAcceptedPrompt) {
            this.syncSubscriberId(subsId, this.userAcceptedPrompt);
          } else if (this.hasDbSubscription === false) {
            this.handleMissingDbSubscription();
          }

          this.statusChangedSubject.next();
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

        this.statusChangedSubject.next();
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
    if (this.hasPromptedThisSession || this.isPromptSnoozed()) {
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
          this.snoozePromptFor24Hours();
          return;
        }

        this.clearPromptSnooze();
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
          this.clearPromptSnooze();
          if (showToast) {
            this.toastr.success('Push notifications enabled');
          }
          this.statusChangedSubject.next();
        },
        error: () => {
          if (showToast) {
            this.toastr.error('Failed to enable push notifications');
          }
        }
      });
  }
}
