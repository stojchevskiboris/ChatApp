namespace ChatApp.Server.Services.ViewModels.PushSubscriptions
{
    public class SaveUserPushSubscriptionModel
    {
        public int? Id { get; set; }
        public int UserId { get; set; }
        public string SubscriberId { get; set; } = string.Empty;
    }
}
