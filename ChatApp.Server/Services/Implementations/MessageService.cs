using ChatApp.Server.Common.Exceptions;
using ChatApp.Server.Configs.Authentication;
using ChatApp.Server.Data.Interfaces;
using ChatApp.Server.Domain.Enums;
using ChatApp.Server.Domain.Models;
using ChatApp.Server.Services.Interfaces;
using ChatApp.Server.Services.Mappers;
using ChatApp.Server.Services.ViewModels.Media;
using ChatApp.Server.Services.ViewModels.Messages;
using Serilog;

namespace ChatApp.Server.Services.Implementations
{
    public class MessageService : IMessageService
    {
        private readonly IMessageRepository _messageRepository;
        private readonly IUserRepository _userRepository;
        private readonly IRecipientRepository _recipientRepository;
        private readonly IGroupRepository _groupRepository;
        private readonly IGroupUserRepository _groupUserRepository;
        private readonly IDictionary<string, int> _connection;
        private readonly IPushNotificationService _pushNotificationService;

        public MessageService(
            IMessageRepository messageRepository,
            IUserRepository userRepository,
            IRecipientRepository recipientRepository,
            IGroupRepository groupRepository,
            IGroupUserRepository groupUserRepository,
            IDictionary<string, int> connection,
            IPushNotificationService pushNotificationService)
        {
            _messageRepository = messageRepository;
            _userRepository = userRepository;
            _recipientRepository = recipientRepository;
            _groupRepository = groupRepository;
            _groupUserRepository = groupUserRepository;
            _connection = connection;
            _pushNotificationService = pushNotificationService;
        }

        public List<MessageViewModel> SearchMessages(MessageSearchModel model)
        {
            if (string.IsNullOrEmpty(model.Query))
            {
                return new List<MessageViewModel>();
            }

            var currentUserId = Context.GetCurrentUserId();
            var queryWords = model.Query.ToLower().Split(new[] { ' ' }, StringSplitOptions.RemoveEmptyEntries);

            if (model.IsGroup)
            {
                if (!IsUserInGroup(model.RecipientId, currentUserId))
                {
                    return new List<MessageViewModel>();
                }

                return _messageRepository.GetMessagesByGroupId(model.RecipientId).Where(x =>
                    !x.HasMedia &&
                    queryWords.All(word =>
                        (x.Content ?? string.Empty).Trim().ToLower().Contains(word)
                    )
                ).ToList().MapToViewModelList();
            }

            return _messageRepository.GetMessagesBySenderAndRecipient(model.RecipientId, currentUserId).Where(x =>
                !x.HasMedia &&
                queryWords.All(word =>
                    (x.Content ?? string.Empty).Trim().ToLower().Contains(word)
                )
            ).ToList().MapToViewModelList();
        }

        public int SendMessage(MessageViewModel model)
        {
            try
            {
                var sender = _userRepository.Get(model.SenderId);
                if (sender == null)
                {
                    throw new CustomException("Invalid sender");
                }

                var isGroupMessage = model.IsGroupMessage || (model.GroupId.HasValue && model.GroupId.Value > 0);
                Recipient recipient;
                User? userRecipient = null;
                Group? groupRecipient = null;

                if (isGroupMessage)
                {
                    var groupId = model.GroupId.HasValue && model.GroupId.Value > 0 ? model.GroupId.Value : model.RecipientId;
                    groupRecipient = _groupRepository.GetGroupWithDetails(groupId);
                    if (groupRecipient == null)
                    {
                        throw new CustomException("Invalid group recipient");
                    }

                    if (!groupRecipient.GroupUsers.Any(gu => gu.UserId == sender.Id))
                    {
                        throw new CustomException("You are not a member of this group");
                    }

                    recipient = EnsureGroupRecipient(groupRecipient);
                }
                else
                {
                    userRecipient = _userRepository.Get(model.RecipientId);
                    if (userRecipient == null)
                    {
                        throw new CustomException("Invalid recipient");
                    }

                    recipient = EnsureRecipient(userRecipient);
                }

                var now = DateTime.UtcNow;
                var message = new Message()
                {
                    Sender = sender,
                    Recipient = recipient,
                    Content = model.Content,
                    HasMedia = model.HasMedia,
                    IsSeen = false,
                    IsDeleted = false,
                    ParentMessage = null,
                    CreatedAt = now,
                    ModifiedAt = now,
                };

                _messageRepository.Create(message);

                if (model.HasMedia)
                {
                    if (model.Media == null)
                    {
                        throw new Exception("media is null");
                    }

                    Media mediaContent = new Media()
                    {
                        MessageId = message.Id,
                        Url = model.Media.Url,
                        FileType = model.Media.FileType,
                        FileSize = model.Media.FileSize,
                        CreatedAt = now,
                        ModifiedAt = now
                    };

                    message.MediaContent = mediaContent;
                    _messageRepository.Update(message);
                }

                if (isGroupMessage && groupRecipient != null)
                {
                    NotifyGroupMembers(sender, groupRecipient, model);
                }
                else if (userRecipient != null)
                {
                    NotifyRecipient(sender, userRecipient, model);
                }

                return message.Id;
            }
            catch
            {
                return 0;
            }
        }

        private void NotifyGroupMembers(User sender, Group group, MessageViewModel model)
        {
            try
            {
                var senderName = $"{sender.FirstName} {sender.LastName}".Trim();
                if (string.IsNullOrWhiteSpace(senderName))
                {
                    senderName = sender.Username;
                }

                var messagePreview = $"{senderName}: {BuildMessagePreview(model)}";
                var title = string.IsNullOrWhiteSpace(group.Name) ? "Group message" : group.Name;
                var iconUrl = group.ProfilePicture?.Url ?? sender.ProfilePicture?.Url;

                var otherMemberIds = group.GroupUsers
                    .Select(gu => gu.UserId)
                    .Where(id => id != sender.Id)
                    .Distinct()
                    .ToList();

                foreach (var memberId in otherMemberIds)
                {
                    bool isOnline = _connection.Any(x => x.Value == memberId);
                    if (isOnline)
                    {
                        continue;
                    }

                    _pushNotificationService.QueueNewMessageNotification(
                        sender.Id,
                        memberId,
                        title,
                        messagePreview,
                        iconUrl);
                }
            }
            catch (Exception ex)
            {
                Log.Error(ex, "Error occurred while sending push notifications to group members");
            }
        }

        private void NotifyRecipient(User sender, User userRecipient, MessageViewModel model)
        {
            try
            {
                if (userRecipient.Id == sender.Id)
                {
                    return;
                }

                bool isRecipientOnline = _connection.Any(x => x.Value == userRecipient.Id);
                if (isRecipientOnline)
                {
                    return;
                }

                var senderName = $"{sender.FirstName} {sender.LastName}".Trim();
                if (string.IsNullOrWhiteSpace(senderName))
                {
                    senderName = sender.Username;
                }

                var messagePreview = BuildMessagePreview(model);
                _pushNotificationService.QueueNewMessageNotification(
                    sender.Id,
                    userRecipient.Id,
                    senderName,
                    messagePreview,
                    sender.ProfilePicture?.Url);
            }
            catch (Exception ex)
            {
                Log.Error(ex, "Error occurred while sending push notification to recipient");
            }
        }

        private static string BuildMessagePreview(MessageViewModel model)
        {
            if (model.HasMedia)
            {
                var fileType = model.Media?.FileType?.ToLowerInvariant() ?? string.Empty;
                if (fileType == "image/gif")
                {
                    return "Sent a GIF";
                }
                if (fileType.StartsWith("image/"))
                {
                    return "Sent a photo";
                }
                if (fileType.StartsWith("video/"))
                {
                    return "Sent a video";
                }
                if (fileType.StartsWith("audio/"))
                {
                    return "Sent an audio message";
                }

                return "Sent an attachment";
            }

            return string.IsNullOrWhiteSpace(model.Content)
                ? "Sent a message"
                : model.Content.Trim();
        }

        private Recipient EnsureRecipient(User userRecipient)
        {
            var recipient = _recipientRepository.GetByUserId(userRecipient.Id);
            if (recipient == null)
            {
                recipient = new Recipient()
                {
                    RecipientUser = userRecipient,
                    RecipientTypeId = (int)RecipientTypeEnum.User,
                    CreatedAt = DateTime.UtcNow,
                    ModifiedAt = DateTime.UtcNow,
                };

                return _recipientRepository.Create(recipient);
            }

            return recipient;
        }

        private Recipient EnsureGroupRecipient(Group group)
        {
            var recipient = _recipientRepository.GetByGroupId(group.Id);
            if (recipient == null)
            {
                recipient = new Recipient()
                {
                    RecipientGroup = group,
                    RecipientTypeId = (int)RecipientTypeEnum.Group,
                    CreatedAt = DateTime.UtcNow,
                    ModifiedAt = DateTime.UtcNow,
                };

                return _recipientRepository.Create(recipient);
            }

            return recipient;
        }

        public List<RecentChatViewModel> GetRecentChats(string searchQuery)
        {
            var currentUserId = Context.GetCurrentUserId();
            var user = _userRepository.Get(currentUserId);
            if (user == null)
            {
                throw new CustomException("User not existing");
            }

            var result = new List<RecentChatViewModel>();

            // Direct chats
            var contactIds = _userRepository.GetContactsByUserId(currentUserId);
            if (contactIds.Count > 0)
            {
                var query = _messageRepository.GetMessagesSentOrReceivedByUser(currentUserId);
                if (query.Any())
                {
                    foreach (var c in contactIds)
                    {
                        var mostRecentMessage = query.FirstOrDefault(x => x.Recipient.RecipientUser.Id == c || x.Sender.Id == c);
                        if (mostRecentMessage == null)
                        {
                            continue;
                        }
                        var isSentMessage = mostRecentMessage.Sender.Id == currentUserId;
                        var recipient = isSentMessage ? mostRecentMessage.Recipient.RecipientUser : mostRecentMessage.Sender;

                        result.Add(new RecentChatViewModel()
                        {
                            Id = mostRecentMessage.Id,
                            IsGroup = false,
                            GroupId = null,
                            RecipientId = recipient.Id,
                            RecipientUsername = recipient.Username,
                            RecipientFirstName = recipient.FirstName,
                            RecipientLastName = recipient.LastName,
                            RecipientProfilePicture = recipient.ProfilePicture?.Url,
                            SenderId = mostRecentMessage.Sender?.Id,
                            SenderFirstName = mostRecentMessage.Sender?.FirstName,
                            SenderLastName = mostRecentMessage.Sender?.LastName,
                            Content = mostRecentMessage.Content,
                            HasMedia = mostRecentMessage.HasMedia,
                            MediaType = mostRecentMessage.MediaContent?.FileType ?? string.Empty,
                            IsSeen = isSentMessage ? true : mostRecentMessage.IsSeen,
                            IsSentMessage = isSentMessage,
                            ParentMessageId = mostRecentMessage.ParentMessage?.Id,
                            CreatedAt = mostRecentMessage.CreatedAt,
                            ModifiedAt = mostRecentMessage.ModifiedAt,
                        });
                    }
                }
            }

            // Group chats
            var groupIds = _groupUserRepository.GetGroupIdsByUserId(currentUserId);
            if (groupIds.Count > 0)
            {
                var groupMessages = _messageRepository.GetLatestMessagesForGroups(groupIds);
                foreach (var groupId in groupIds)
                {
                    var mostRecentMessage = groupMessages.FirstOrDefault(x => x.Recipient?.RecipientGroup?.Id == groupId);
                    if (mostRecentMessage == null || mostRecentMessage.Recipient?.RecipientGroup == null)
                    {
                        continue;
                    }

                    var group = mostRecentMessage.Recipient.RecipientGroup;
                    var isSentMessage = mostRecentMessage.Sender?.Id == currentUserId;

                    result.Add(new RecentChatViewModel()
                    {
                        Id = mostRecentMessage.Id,
                        IsGroup = true,
                        GroupId = group.Id,
                        RecipientId = group.Id,
                        RecipientUsername = string.Empty,
                        RecipientFirstName = group.Name,
                        RecipientLastName = string.Empty,
                        RecipientProfilePicture = group.ProfilePicture?.Url,
                        SenderId = mostRecentMessage.Sender?.Id,
                        SenderFirstName = mostRecentMessage.Sender?.FirstName,
                        SenderLastName = mostRecentMessage.Sender?.LastName,
                        Content = mostRecentMessage.Content,
                        HasMedia = mostRecentMessage.HasMedia,
                        MediaType = mostRecentMessage.MediaContent?.FileType ?? string.Empty,
                        IsSeen = true,
                        IsSentMessage = isSentMessage,
                        ParentMessageId = mostRecentMessage.ParentMessage?.Id,
                        CreatedAt = mostRecentMessage.CreatedAt,
                        ModifiedAt = mostRecentMessage.ModifiedAt,
                    });
                }
            }

            if (!string.IsNullOrWhiteSpace(searchQuery))
            {
                var queryWords = searchQuery.ToLower().Split(new[] { ' ' }, StringSplitOptions.RemoveEmptyEntries);

                result = result.Where(x =>
                    queryWords.All(word =>
                        (x.RecipientFirstName ?? string.Empty).ToLower().Contains(word) ||
                        (x.RecipientLastName ?? string.Empty).ToLower().Contains(word) ||
                        (x.RecipientUsername ?? string.Empty).ToLower().Contains(word) ||
                        (x.Content ?? string.Empty).ToLower().Contains(word)
                    )
                ).ToList();
            }

            return result.OrderByDescending(x => x.CreatedAt).ToList();
        }

        public bool SetMessageSeen(int messageId)
        {
            var currentUserId = Context.GetCurrentUserId();

            var message = _messageRepository.Get(messageId);
            if (message != null)
            {
                if (message.Recipient?.RecipientTypeId == (int)RecipientTypeEnum.Group)
                {
                    return true;
                }

                message.IsSeen = true;
                _messageRepository.Update(message);

                if (message.Sender != null && message.Recipient?.RecipientUser?.Id == currentUserId)
                {
                    _pushNotificationService.ResetThrottle(currentUserId, message.Sender.Id);
                }

                return true;
            }

            return false;
        }

        public bool DeleteMessage(int messageId)
        {
            var currentUserId = Context.GetCurrentUserId();

            var message = _messageRepository.Get(messageId);
            if (message != null)
            {
                var isSender = message.Sender?.Id == currentUserId;
                var isGroupAdminOrOwner = false;

                if (!isSender && message.Recipient?.RecipientTypeId == (int)RecipientTypeEnum.Group && message.Recipient.RecipientGroup != null)
                {
                    var membership = _groupUserRepository.GetByGroupAndUserId(message.Recipient.RecipientGroup.Id, currentUserId);
                    isGroupAdminOrOwner = membership != null && membership.Role >= (int)GroupRoleEnum.Admin;
                }

                if (!isSender && !isGroupAdminOrOwner)
                {
                    return false;
                }

                message.IsDeleted = true;
                _messageRepository.Update(message);
                return true;
            }

            return false;
        }

        public MessagesChatModel GetRecentMessages(int recipientId, bool isGroup = false)
        {
            var currentUserId = Context.GetCurrentUserId();
            List<Message> messages;

            if (isGroup)
            {
                if (!IsUserInGroup(recipientId, currentUserId))
                {
                    return new MessagesChatModel();
                }

                messages = _messageRepository.GetMessagesByGroupId(recipientId);
            }
            else
            {
                var recipientUser = _userRepository.Get(recipientId);
                if (recipientUser == null)
                {
                    return new MessagesChatModel();
                }

                messages = _messageRepository.GetMessagesBySenderAndRecipient(currentUserId, recipientId);
                _messageRepository.UpdateMessagesSeen(messages, currentUserId);
                _pushNotificationService.ResetThrottle(currentUserId, recipientId);
            }

            var result = messages
                .Take(30)
                .OrderBy(x => x.CreatedAt)
                .ToList();

            var oldestMessage = result.FirstOrDefault();
            var lastMessageId = oldestMessage?.Id ?? 0;
            if (oldestMessage == null && result.Any())
            {
                lastMessageId = -1;
            }

            return new MessagesChatModel()
            {
                OldestMessageId = lastMessageId,
                Messages = result.MapToViewModelList()
            };
        }

        public MessagesChatModel FetchOlderMessages(MessagesHttpRequest model)
        {
            var currentUserId = Context.GetCurrentUserId();
            var oldestMessageBefore = _messageRepository.Get(model.OldestMessageId);
            if (oldestMessageBefore == null)
            {
                return new MessagesChatModel { OldestMessageId = -2 };
            }

            List<Message> sourceMessages;
            if (model.IsGroup)
            {
                if (!IsUserInGroup(model.RecipientId, currentUserId))
                {
                    return new MessagesChatModel();
                }
                sourceMessages = _messageRepository.GetMessagesByGroupId(model.RecipientId);
            }
            else
            {
                var recipientUser = _userRepository.Get(model.RecipientId);
                if (recipientUser == null)
                {
                    return new MessagesChatModel();
                }
                sourceMessages = _messageRepository.GetMessagesBySenderAndRecipient(currentUserId, model.RecipientId);
            }

            var result = sourceMessages
                .Where(x => x.CreatedAt < oldestMessageBefore.CreatedAt)
                .Take(30)
                .OrderBy(x => x.CreatedAt)
                .ToList();

            var oldestMessageAfter = result.FirstOrDefault();
            var oldestMessageId = oldestMessageAfter?.Id ?? 0;
            if (oldestMessageAfter == null && result.Any())
            {
                oldestMessageId = -1;
            }
            if (!result.Any())
            {
                oldestMessageId = -2;
            }

            return new MessagesChatModel()
            {
                OldestMessageId = oldestMessageId,
                Messages = result.MapToViewModelList()
            };
        }

        public MessagesChatModel FetchMessagesNewerThanMessageId(MessagesHttpRequest model)
        {
            var currentUserId = Context.GetCurrentUserId();
            var oldestMessage = _messageRepository.Get(model.OldestMessageId);
            if (oldestMessage == null)
            {
                return new MessagesChatModel { OldestMessageId = -2 };
            }

            List<Message> sourceMessages;
            if (model.IsGroup)
            {
                if (!IsUserInGroup(model.RecipientId, currentUserId))
                {
                    return new MessagesChatModel();
                }
                sourceMessages = _messageRepository.GetMessagesByGroupId(model.RecipientId);
            }
            else
            {
                var recipientUser = _userRepository.Get(model.RecipientId);
                if (recipientUser == null)
                {
                    return new MessagesChatModel();
                }
                sourceMessages = _messageRepository.GetMessagesBySenderAndRecipient(currentUserId, model.RecipientId);
            }

            var result = sourceMessages
                .Where(x => x.CreatedAt >= oldestMessage.CreatedAt)
                .OrderBy(x => x.CreatedAt)
                .ToList();

            var oldestMessageId = oldestMessage?.Id ?? 0;
            if (oldestMessage == null && result.Any())
            {
                oldestMessageId = -1;
            }
            if (!result.Any())
            {
                oldestMessageId = -2;
            }

            return new MessagesChatModel()
            {
                OldestMessageId = oldestMessageId,
                Messages = result.MapToViewModelList()
            };
        }

        public List<SharedMediaViewModel> GetSharedMedia(int recipientId, bool isGroup = false)
        {
            var currentUserId = Context.GetCurrentUserId();
            var currentUser = _userRepository.Get(currentUserId);
            if (currentUser == null)
            {
                return new List<SharedMediaViewModel>();
            }

            List<Message> sourceMessages;
            if (isGroup)
            {
                if (!IsUserInGroup(recipientId, currentUserId))
                {
                    return new List<SharedMediaViewModel>();
                }
                sourceMessages = _messageRepository.GetMessagesByGroupId(recipientId);
            }
            else
            {
                var recipientUser = _userRepository.Get(recipientId);
                if (recipientUser == null)
                {
                    return new List<SharedMediaViewModel>();
                }
                sourceMessages = _messageRepository.GetMessagesBySenderAndRecipient(currentUserId, recipientId);
            }

            var sharedMediaMessages = sourceMessages
                .Where(x => x.HasMedia && x.MediaContent != null)
                .ToList();

            return sharedMediaMessages.MapToSharedMediaModelList();
        }

        private bool IsUserInGroup(int groupId, int userId)
        {
            return _groupUserRepository.GetByGroupAndUserId(groupId, userId) != null;
        }
    }
}
