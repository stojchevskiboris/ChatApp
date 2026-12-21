import { HTTP_INTERCEPTORS, provideHttpClient, withInterceptorsFromDi, withXhr } from '@angular/common/http';
import { NgModule } from '@angular/core';
import { FormsModule, ReactiveFormsModule } from '@angular/forms';
import { BrowserModule } from '@angular/platform-browser';
import { BrowserAnimationsModule } from '@angular/platform-browser/animations';
import { provideAnimationsAsync } from '@angular/platform-browser/animations/async';
import { MatIconModule } from '@angular/material/icon';

import { AppRoutingModule } from './app-routing.module';
import { AppComponent } from './app.component';
import { LoginComponent } from './components/login/login.component';
import { AuthService } from './services/auth.service';
import { AuthInterceptor } from './interceptors/auth.interceptor';
import { HomeComponent } from './components/home/home.component';
import { UserService } from './services/user.service';
import { DataService } from './services/data.service';
import { MaterialModule } from './shared/angular-material/material.module';
import { AccountOverviewComponent } from './components/account-overview/account-overview.component';
import { ChatComponent } from './components/chat/chat.component';
import { ChatSettingsComponent } from './components/chat-settings/chat-settings.component';
import { AccountSettingsComponent } from './components/account-settings/account-settings.component';
import { LeftPaneComponent } from './components/left-pane/left-pane.component';
import { ChatDatePipe } from './shared/pipes/chat-date.pipe';
import { LastActivePipe } from './shared/pipes/last-active.pipe';
import { NgScrollbarModule, provideScrollbarOptions } from 'ngx-scrollbar';
import { GifSearchComponent } from './components/gif-search/gif-search.component';
import { AddContactDialogComponent } from './components/dialogs/add-contact-dialog/add-contact-dialog.component';
import { CreateGroupDialogComponent } from './components/dialogs/create-group-dialog/create-group-dialog.component';
import { EditGroupDialogComponent } from './components/dialogs/edit-group-dialog/edit-group-dialog.component';
import { SignOutDialogComponent } from './components/dialogs/sign-out-dialog/sign-out-dialog.component';
import { EnableNotificationsDialogComponent } from './components/dialogs/enable-notifications-dialog/enable-notifications-dialog.component';
import { ContactsComponent } from './components/contacts/contacts.component';
import { provideToastr, ToastrModule } from 'ngx-toastr';
import { RemoveContactDialogComponent } from './components/dialogs/remove-contact-dialog/remove-contact-dialog.component';
import { DatePipe } from '@angular/common';
import { RemoveMediaDialogComponent } from './components/dialogs/remove-media-dialog/remove-media-dialog.component';
import { MediaPreviewDialogComponent } from './components/dialogs/media-preview-dialog/media-preview-dialog.component';
import { MessageDatePipe } from './shared/pipes/message-date.pipe';
import { SignalRService } from './services/signalr.service';
import { TimeStampLocalePipe } from './shared/pipes/time-stamp-locale.pipe';
import { DateTimeLocalePipe } from './shared/pipes/date-time-locale.pipe';
import { LinkifyPipe } from './shared/pipes/linkify.pipe';
import { AdminPanelComponent } from './components/admin-panel/admin-panel.component';
import { UsersRegistryComponent } from './components/admin-panel/registries/users-registry/users-registry.component';
import { RolesRegistryComponent } from './components/admin-panel/registries/roles-registry/roles-registry.component';
import { GroupsRegistryComponent } from './components/admin-panel/registries/groups-registry/groups-registry.component';
import { GroupUsersRegistryComponent } from './components/admin-panel/registries/group-users-registry/group-users-registry.component';
import { MessagesRegistryComponent } from './components/admin-panel/registries/messages-registry/messages-registry.component';
import { MediaRegistryComponent } from './components/admin-panel/registries/media-registry/media-registry.component';
import { RecipientsRegistryComponent } from './components/admin-panel/registries/recipients-registry/recipients-registry.component';
import { RequestsRegistryComponent } from './components/admin-panel/registries/requests-registry/requests-registry.component';
import { PushSubscriptionsRegistryComponent } from './components/admin-panel/registries/push-subscriptions-registry/push-subscriptions-registry.component';
import { SavePushSubscriptionModalComponent } from './components/admin-panel/registries/push-subscriptions-registry/save-push-subscription-modal/save-push-subscription-modal.component';
import { QueryEditorComponent } from './components/admin-panel/registries/query-editor/query-editor.component';
import { SortArrowComponent } from './components/shared/sort-arrow.component';
import { RemoveItemDialogComponent } from './components/shared/remove-item-dialog';
import { SaveUserModalComponent } from './components/admin-panel/registries/users-registry/save-user-modal/save-user-modal.component';
import { SaveGroupModalComponent } from './components/admin-panel/registries/groups-registry/save-group-modal/save-group-modal.component';
import { SaveGroupUserModalComponent } from './components/admin-panel/registries/group-users-registry/save-group-user-modal/save-group-user-modal.component';
import { UpdateRequestModalComponent } from './components/admin-panel/registries/requests-registry/update-request-modal/update-request-modal.component';
import { UpdateRoleModalComponent } from './components/admin-panel/registries/roles-registry/update-role-modal/update-role-modal.component';

@NgModule({
  declarations: [
    AppComponent,
    LoginComponent,
    HomeComponent,
    AccountOverviewComponent,
    ChatComponent,
    ChatSettingsComponent,
    AccountSettingsComponent,
    LeftPaneComponent,
    ChatDatePipe,
    LastActivePipe,
    MessageDatePipe,
    GifSearchComponent,
    AddContactDialogComponent,
    CreateGroupDialogComponent,
    EditGroupDialogComponent,
    SignOutDialogComponent,
    EnableNotificationsDialogComponent,
    ContactsComponent,
    RemoveContactDialogComponent,
    RemoveMediaDialogComponent,
    MediaPreviewDialogComponent,
    TimeStampLocalePipe,
    DateTimeLocalePipe,
    LinkifyPipe,
    AdminPanelComponent,
    UsersRegistryComponent,
    RolesRegistryComponent,
    GroupsRegistryComponent,
    GroupUsersRegistryComponent,
    MessagesRegistryComponent,
    MediaRegistryComponent,
    RecipientsRegistryComponent,
    RequestsRegistryComponent,
    PushSubscriptionsRegistryComponent,
    SavePushSubscriptionModalComponent,
    QueryEditorComponent,
    SortArrowComponent,
    RemoveItemDialogComponent,
    SaveUserModalComponent,
    SaveGroupModalComponent,
    SaveGroupUserModalComponent,
    UpdateRequestModalComponent,
    UpdateRoleModalComponent
  ],
  imports: [
    BrowserModule,
    FormsModule,
    ReactiveFormsModule,
    AppRoutingModule,
    MaterialModule,
    BrowserAnimationsModule,
    MatIconModule,
    NgScrollbarModule,
    ToastrModule.forRoot(),
  ],
  providers: [
    provideHttpClient(withInterceptorsFromDi(), withXhr()),
    DatePipe,
    DataService,
    AuthService,
    UserService,
    SignalRService,
    {
      provide: HTTP_INTERCEPTORS,
      useClass: AuthInterceptor,
      multi: true
    },
    provideScrollbarOptions({
      orientation: 'vertical',
      position: 'native',
      visibility: 'visible',
      // visibility: 'hover',
      appearance: 'native',
      withButtons: false,
      trackClass: 'scrollbar-track',
      thumbClass: 'scrollbar-thumb',
    }),
    provideAnimationsAsync(),
    provideToastr({
      tapToDismiss: true,
      closeButton: true,
      preventDuplicates: true,
      countDuplicates: true,
      resetTimeoutOnDuplicate: true,
      includeTitleDuplicates: true,
      newestOnTop: true,
      progressBar: true,
      progressAnimation: 'decreasing',
      timeOut: 4000,
      extendedTimeOut: 3000,
      disableTimeOut: false,
      easeTime: 200,
      positionClass: 'toast-bottom-center',
    })
  ],
  exports: [
    MaterialModule,
  ],
  bootstrap: [AppComponent]
})
export class AppModule { }