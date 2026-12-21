import { Injectable } from '@angular/core';
import { Router } from '@angular/router';
import { HubConnection, HubConnectionBuilder, HubConnectionState, HttpTransportType } from '@microsoft/signalr';
import { AuthService } from './auth.service';
import { MessageViewModel } from '../models/message-view-model';
import { environment } from '../../environments/environment';

@Injectable({
  providedIn: 'root'
})
export class SignalRService {

  private hubUrl = environment.signalRUrl;
  hubConnection: HubConnection;
  currentUserId: string;

  constructor(
    private authService: AuthService,
    private router: Router
  ) {
    this.ensureHubConnection();
  }

  private ensureHubConnection(): HubConnection | null {
    const userId = this.authService.getUserId();
    if (!userId) {
      return null;
    }

    if (!this.hubConnection || this.currentUserId !== userId) {
      if (this.hubConnection && this.hubConnection.state !== HubConnectionState.Disconnected) {
        this.hubConnection.stop().catch(() => {});
      }
      this.currentUserId = userId;
      this.hubConnection = new HubConnectionBuilder()
        .withUrl(this.hubUrl + `?userId=${this.currentUserId}`, {
          skipNegotiation: true,
          transport: HttpTransportType.WebSockets,
        })
        .build();
    }

    return this.hubConnection;
  }

  getHubConnection(): HubConnection {
    return this.ensureHubConnection() || this.hubConnection;
  }

  async connect(): Promise<void> {
    try {
      const connection = this.ensureHubConnection();
      if (!connection) {
        this.router.navigate(['/login']);
        return;
      }

      if (connection.state === HubConnectionState.Disconnected) {
        await connection.start();
      }
    } catch (err) {
    }
  }

  async disconnect(clearCache: boolean = true): Promise<void> {
    try {
      if (this.hubConnection && this.hubConnection.state !== HubConnectionState.Disconnected) {
        await this.hubConnection.stop();
      }
      this.hubConnection = null;
      this.currentUserId = null;

      if (clearCache) {
        localStorage.clear();
        window.location.reload();
      }
    } catch (err) {
    }
  }

  async sendMessage(toUserId: number, message: MessageViewModel): Promise<void> {
    try {
      const connection = this.ensureHubConnection();
      if (connection) {
        await connection.invoke('SendMessage', +this.currentUserId, toUserId, message);
      }
    } catch (err) { }
  }

  async deleteMessage(toUserId: number, messageId: number): Promise<void> {
    try {
      const connection = this.ensureHubConnection();
      if (connection) {
        await connection.invoke('DeleteMessage', +this.currentUserId, toUserId, messageId);
      }
    } catch (err) { }
  }

  async setMessageSeen(toUserId: number, messageId: number): Promise<void> {
    try {
      const connection = this.ensureHubConnection();
      if (connection) {
        await connection.invoke('SetMessageSeen', +this.currentUserId, toUserId, messageId);
      }
    } catch (err) { }
  }

  async onTypingEvent(toUserId: number): Promise<void> {
    try {
      const connection = this.ensureHubConnection();
      if (connection) {
        await connection.invoke('Typing', +this.currentUserId, toUserId);
      }
    } catch (err) {
    }
  }

  async newRequest(toUserId: number): Promise<void> {
    try {
      const connection = this.ensureHubConnection();
      if (connection) {
        await connection.invoke('NewRequest', toUserId);
      }
    } catch (err) {
    }
  }

  async sendGroupMessage(groupId: number, message: MessageViewModel): Promise<void> {
    try {
      const connection = this.ensureHubConnection();
      if (connection) {
        await connection.invoke('SendGroupMessage', groupId, message);
      }
    } catch (err) { }
  }

  async deleteGroupMessage(groupId: number, messageId: number): Promise<void> {
    try {
      const connection = this.ensureHubConnection();
      if (connection) {
        await connection.invoke('DeleteGroupMessage', groupId, messageId);
      }
    } catch (err) { }
  }

  async onGroupTypingEvent(groupId: number): Promise<void> {
    try {
      const connection = this.ensureHubConnection();
      if (connection) {
        await connection.invoke('GroupTyping', groupId, +this.currentUserId);
      }
    } catch (err) { }
  }
}
