using ChatApp.Server.Data.Utils;
using ChatApp.Server.Domain.Models;

namespace ChatApp.Server.Data.Interfaces
{
    public interface IPushNotificationThrottleRepository : IRepository<PushNotificationThrottle>
    {
        PushNotificationThrottle? GetByPair(int recipientUserId, int senderUserId);
        void ResetThrottle(int recipientUserId, int senderUserId);
    }
}
