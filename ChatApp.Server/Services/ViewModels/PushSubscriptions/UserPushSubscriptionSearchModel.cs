using ChatApp.Server.Services.ViewModels.Common;

namespace ChatApp.Server.Services.ViewModels.PushSubscriptions
{
    public class UserPushSubscriptionSearchModel : BaseSearchModel
    {
        public int? UserId { get; set; }
        public string? Username { get; set; }
        public string? SubscriberId { get; set; }
    }
}
