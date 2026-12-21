namespace ChatApp.Server.Services.ViewModels.Messages
{
    public class RecentChatViewModel
    {
        public int Id { get; set; }
        public int RecipientId { get; set; }
        public bool IsGroup { get; set; }
        public int? GroupId { get; set; }
        public int? SenderId { get; set; }
        public string? SenderFirstName { get; set; }
        public string? SenderLastName { get; set; }
        public string RecipientUsername { get; set; } = string.Empty;
        public string RecipientFirstName { get; set; } = string.Empty;
        public string RecipientLastName { get; set; } = string.Empty;
        public string? RecipientProfilePicture { get; set; }
        public string Content { get; set; } = string.Empty;
        public bool HasMedia { get; set; }
        public string MediaType { get; set; }
        public bool IsSeen { get; set; }
        public bool IsSentMessage { get; set; }
        public int? ParentMessageId { get; set; }
        public DateTime CreatedAt { get; set; }
        public DateTime ModifiedAt { get; set; }
    }
}
