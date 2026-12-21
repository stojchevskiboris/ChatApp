using ChatApp.Server.Domain.Enums;
using ChatApp.Server.Domain.Models;
using ChatApp.Server.Services.ViewModels.Messages;

namespace ChatApp.Server.Services.Mappers
{
    public static class MessageMapper
    {
        public static RecentChatViewModel MapToRecentChatModel(this Message message)
        {
            if (message == null)
                return null;

            var isGroup = message.Recipient?.RecipientTypeId == (int)RecipientTypeEnum.Group
                && message.Recipient?.RecipientGroup != null;

            var model = new RecentChatViewModel
            {
                Id = message.Id,
                IsGroup = isGroup,
                GroupId = isGroup ? message.Recipient!.RecipientGroup!.Id : null,
                RecipientId = isGroup
                    ? message.Recipient!.RecipientGroup!.Id
                    : message.Recipient?.RecipientUser?.Id ?? 0,
                RecipientUsername = isGroup ? "" : message.Recipient?.RecipientUser?.Username ?? "",
                RecipientFirstName = isGroup
                    ? message.Recipient!.RecipientGroup!.Name
                    : message.Recipient?.RecipientUser?.FirstName ?? "",
                RecipientLastName = isGroup ? "" : message.Recipient?.RecipientUser?.LastName ?? "",
                RecipientProfilePicture = isGroup
                    ? message.Recipient!.RecipientGroup!.ProfilePicture?.Url
                    : message.Recipient?.RecipientUser?.ProfilePicture?.Url,
                SenderId = message.Sender?.Id,
                SenderFirstName = message.Sender?.FirstName,
                SenderLastName = message.Sender?.LastName,
                Content = message.Content ?? "",
                HasMedia = message.HasMedia,
                IsSeen = message.IsSeen,
                ParentMessageId = message.ParentMessage?.Id,
                CreatedAt = message.CreatedAt,
                ModifiedAt = message.ModifiedAt
            };

            return model;
        }

        public static List<RecentChatViewModel> MapToRecentChatsModelList(this List<Message> messages)
        {
            return messages.Select(x => x.MapToRecentChatModel()).ToList();
        }

        public static MessageViewModel MapToViewModel(this Message message)
        {
            if (message == null)
                return null;

            var isGroup = message.Recipient?.RecipientTypeId == (int)RecipientTypeEnum.Group
                && message.Recipient?.RecipientGroup != null;

            var model = new MessageViewModel
            {
                Id = message.Id,
                IsGroupMessage = isGroup,
                GroupId = isGroup ? message.Recipient!.RecipientGroup!.Id : null,
                RecipientId = isGroup
                    ? message.Recipient!.RecipientGroup!.Id
                    : message.Recipient?.RecipientUser?.Id ?? 0,
                SenderId = message.Sender?.Id ?? 0,
                SenderFirstName = message.Sender?.FirstName,
                SenderLastName = message.Sender?.LastName,
                SenderUsername = message.Sender?.Username,
                SenderProfilePicture = message.Sender?.ProfilePicture?.Url,
                Content = message.Content ?? "",
                HasMedia = message.HasMedia,
                Media = message.MediaContent?.MapToViewModel(),
                IsSeen = message.IsSeen,
                ParentMessage = message.ParentMessage?.Id,
                CreatedAt = message.CreatedAt,
                ModifiedAt = message.ModifiedAt
            };

            return model;
        }

        public static List<MessageViewModel> MapToViewModelList(this List<Message> messages)
        {
            return messages.Select(x => x.MapToViewModel()).ToList();
        }
    }
}
