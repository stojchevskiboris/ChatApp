import { Injectable, NgZone } from '@angular/core';
import { DataService } from './data.service';
import { environment } from '../../environments/environment';

declare global {
  interface Window {
    pushalertbyiw?: any[];
    PushAlertCo?: {
      subs_id?: string;
    };
  }
}

@Injectable({
  providedIn: 'root'
})
export class PushNotificationService {
  private registerEndpoint = '/Users/RegisterPushSubscription';
  private removeEndpoint = '/Users/RemovePushSubscription';
  private initialized = false;
  private lastSyncedKey: string | null = null;
  private currentSubscriberId: string | null = null;

  constructor(
    private dataService: DataService,
    private ngZone: NgZone
  ) {}

  initAndSync(): void {
    const existingSubsId = this.getCurrentSubscriberId();
    if (existingSubsId) {
      this.syncSubscriberId(existingSubsId);
    }

    if (this.initialized) {
      return;
    }
    this.initialized = true;

    window.pushalertbyiw = window.pushalertbyiw || [];

    window.pushalertbyiw.push([
      'onReady',
      () => {
        this.ngZone.run(() => {
          const subsId = this.getCurrentSubscriberId();
          if (subsId) {
            this.syncSubscriberId(subsId);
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
          if (subsId) {
            this.syncSubscriberId(subsId);
          }
        });
      }
    ]);
  }

  getCurrentSubscriberId(): string | null {
    const subsId = window.PushAlertCo?.subs_id || this.currentSubscriberId;
    return subsId && subsId.trim() ? subsId.trim() : null;
  }

  unregisterCurrentDevice(token: string | null): void {
    const subscriberId = this.getCurrentSubscriberId();
    this.lastSyncedKey = null;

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

  private syncSubscriberId(subscriberId: string): void {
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
        },
        error: () => {
          // Will retry on next initAndSync / login
        }
      });
  }
}
