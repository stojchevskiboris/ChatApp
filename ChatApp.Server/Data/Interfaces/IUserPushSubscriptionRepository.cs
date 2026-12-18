using ChatApp.Server.Data.Utils;
using ChatApp.Server.Domain.Models;

namespace ChatApp.Server.Data.Interfaces
{
    public interface IUserPushSubscriptionRepository : IRepository<UserPushSubscription>
    {
        List<string> GetSubscriberIdsByUserId(int userId);
        void UpsertSubscription(int userId, string subscriberId);
        void RemoveSubscription(int userId, string subscriberId);
        void RemoveAllByUserId(int userId);
    }
}
