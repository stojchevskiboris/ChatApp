using ChatApp.Server.Services.ViewModels.Media;

namespace ChatApp.Server.Services.ViewModels.Messages
{
    public class MessageViewModel
    {
        public int Id { get; set; }

        public int SenderId { get; set; }

        public string? SenderFirstName { get; set; }

        public string? SenderLastName { get; set; }

        public string? SenderUsername { get; set; }

        public string? SenderProfilePicture { get; set; }

        public int RecipientId { get; set; }

        public bool IsGroupMessage { get; set; }

        public int? GroupId { get; set; }

        public string Content { get; set; } = "";

        public bool HasMedia { get; set; }

        public MediaViewModel? Media { get; set; }

        public bool IsSeen { get; set; }

        public int? ParentMessage { get; set; }

        public DateTime CreatedAt { get; set; }

        public DateTime ModifiedAt { get; set; }
    }
}