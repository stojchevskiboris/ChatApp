import { MessageMediaViewModel } from './message-media-view-model';

export class MessageViewModel {
  id: number = 0;
  senderId: number = 0;
  senderFirstName?: string;
  senderLastName?: string;
  senderUsername?: string;
  senderProfilePicture?: string;
  recipientId: number = 0;
  isGroupMessage?: boolean = false;
  groupId?: number | null = null;
  content: string = '';
  media: MessageMediaViewModel | null = null;
  type: string = '';
  hasMedia: boolean = false;
  isSeen: boolean = false;
  parentMessageId: number = 0;
  createdAt: string = '';
  modifiedAt: string = '';
}
