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
        private readonly IDictionary<string, int> _connection;
        private readonly IPushNotificationService _pushNotificationService;

        public MessageService(
            IMessageRepository messageRepository,
            IUserRepository userRepository,
            IRecipientRepository recipientRepository,
            IDictionary<string, int> connection,
            IPushNotificationService pushNotificationService)
        {
            _messageRepository = messageRepository;
            _userRepository = userRepository;
            _recipientRepository = recipientRepository;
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

            var result = new List<MessageViewModel>();

            if (!string.IsNullOrWhiteSpace(model.Query))
            {
                var queryWords = model.Query.ToLower().Split(new[] { ' ' }, StringSplitOptions.RemoveEmptyEntries);

                result = _messageRepository.GetMessagesBySenderAndRecipient(model.RecipientId, currentUserId).Where(x =>
                    !x.HasMedia &&
                    queryWords.All(word =>
                        x.Content.Trim().ToLower().Contains(word)
                    )
                ).ToList().MapToViewModelList();
            }

            return result;
        }

        public int SendMessage(MessageViewModel model)
        {
            try
            {
                var sender = _userRepository.Get(model.SenderId);
                var userRecipient = _userRepository.Get(model.RecipientId);

                if (sender == null || userRecipient == null)
                {
                    throw new CustomException("Invalid sender or recipient");
                }

                var recipient = EnsureRecipient(sender, userRecipient);

                var message = new Message()
                {
                    Sender = sender,
                    Recipient = recipient,
                    Content = model.Content,
                    HasMedia = model.HasMedia,
                    IsSeen = false,
                    IsDeleted = false,
                    ParentMessage = null,
                    CreatedAt = DateTime.UtcNow,
                    ModifiedAt = DateTime.UtcNow,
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
                        CreatedAt = DateTime.UtcNow,
                        ModifiedAt = DateTime.UtcNow
                    };

                    message.MediaContent = mediaContent;

                    _messageRepository.Update(message);
                }

                NotifyRecipient(sender, userRecipient, model);

                return message.Id;
            }
            catch
            {
                return 0;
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

        private Recipient EnsureRecipient(User sender, User userRecipient)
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

        public List<RecentChatViewModel> GetRecentChats(string searchQuery)
        {
            var currentUserId = Context.GetCurrentUserId();
            var user = _userRepository.Get(currentUserId);
            if (user == null)
            {
                throw new CustomException("User not existing");
            }

            var result = new List<RecentChatViewModel>();

            var contactIds = _userRepository.GetContactsByUserId(currentUserId);
            if (contactIds.Count == 0)
            {
                return new List<RecentChatViewModel>();
            }

            var query = _messageRepository.GetMessagesSentOrReceivedByUser(currentUserId);

            if (!query.Any())
            {
                return new List<RecentChatViewModel>();
            }

            foreach (var c in contactIds)
            {
                if (query.Any(x => x.Recipient.RecipientUser.Id == c || x.Sender.Id == c))
                {
                    var mostRecentMessage = query.Where(x => x.Recipient.RecipientUser.Id == c || x.Sender.Id == c).FirstOrDefault();
                    if (mostRecentMessage == null)
                    {
                        continue;
                    }
                    var isSentMessage = mostRecentMessage.Sender.Id == currentUserId;

                    var recipient = isSentMessage ?
                        mostRecentMessage.Recipient.RecipientUser : mostRecentMessage.Sender;

                    result.Add(new RecentChatViewModel()
                    {
                        Id = mostRecentMessage.Id,
                        RecipientId = recipient.Id,
                        RecipientUsername = recipient.Username,
                        RecipientFirstName = recipient.FirstName,
                        RecipientLastName = recipient.LastName,
                        RecipientProfilePicture = recipient.ProfilePicture?.Url,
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

            if (!string.IsNullOrWhiteSpace(searchQuery))
            {
                var queryWords = searchQuery.ToLower().Split(new[] { ' ' }, StringSplitOptions.RemoveEmptyEntries);

                result = result.Where(x =>
                    queryWords.All(word =>
                        x.RecipientFirstName.ToLower().Contains(word) ||
                        x.RecipientLastName.ToLower().Contains(word) ||
                        x.RecipientUsername.ToLower().Contains(word) ||
                        x.Content.ToLower().Contains(word)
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
                if (message.Sender?.Id != currentUserId)
                {
                    return false;
                }

                message.IsDeleted = true;
                _messageRepository.Update(message);
                return true;
            }

            return false;
        }

        public MessagesChatModel GetRecentMessages(int recipientUserId)
        {
            var recipientUser = _userRepository.Get(recipientUserId);
            var currentUserId = Context.GetCurrentUserId();


            if (recipientUser == null)
            {
                return new MessagesChatModel();
            }

            var messages = _messageRepository.GetMessagesBySenderAndRecipient(currentUserId, recipientUserId);

            _messageRepository.UpdateMessagesSeen(messages, currentUserId);
            _pushNotificationService.ResetThrottle(currentUserId, recipientUserId);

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
            var recipientUser = _userRepository.Get(model.RecipientId);
            var currentUserId = Context.GetCurrentUserId();

            if (recipientUser == null)
            {
                return new MessagesChatModel();
            }

            var oldestMessageBefore = _messageRepository.Get(model.OldestMessageId);

            var result = _messageRepository
                .GetMessagesBySenderAndRecipient(currentUserId, model.RecipientId)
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
            var recipientUser = _userRepository.Get(model.RecipientId);
            var currentUserId = Context.GetCurrentUserId();

            if (recipientUser == null)
            {
                return new MessagesChatModel();
            }

            var oldestMessage = _messageRepository.Get(model.OldestMessageId);

            var result = _messageRepository
                .GetMessagesBySenderAndRecipient(currentUserId, model.RecipientId)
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

        public List<SharedMediaViewModel> GetSharedMedia(int recipientId)
        {
            var currentUserId = Context.GetCurrentUserId();
            var currentUser = _userRepository.Get(currentUserId);
            var recipientUser = _userRepository.Get(recipientId);

            if (recipientUser == null || currentUser == null)
            {
                return new List<SharedMediaViewModel>();
            }

            var sharedMediaMessages = _messageRepository.GetMessagesBySenderAndRecipient(currentUserId, recipientId)
                .Where(x => x.HasMedia && x.MediaContent != null)
                .ToList();

            return sharedMediaMessages.MapToSharedMediaModelList();
        }
    }
}