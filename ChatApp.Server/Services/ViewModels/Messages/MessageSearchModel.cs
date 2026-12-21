namespace ChatApp.Server.Services.ViewModels.Messages
{
    public class MessageSearchModel
    {
        public int RecipientId { get; set; }

        public bool IsGroup { get; set; }

        public string Query { get; set; } = string.Empty;
    }
}
