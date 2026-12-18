using ChatApp.Server.Data.Interfaces;
using ChatApp.Server.Data.Utils;
using ChatApp.Server.Domain.Models;

namespace ChatApp.Server.Data.Implementations
{
    public class PushNotificationThrottleRepository : Repository<PushNotificationThrottle>, IPushNotificationThrottleRepository
    {
        private readonly ChatAppDbContext _context;

        public PushNotificationThrottleRepository(ChatAppDbContext context) : base(context)
        {
            _context = context;
        }

        public PushNotificationThrottle? GetByPair(int recipientUserId, int senderUserId)
        {
            return _context.PushNotificationThrottles
                .FirstOrDefault(x => x.RecipientUserId == recipientUserId && x.SenderUserId == senderUserId);
        }

        public void ResetThrottle(int recipientUserId, int senderUserId)
        {
            var throttle = _context.PushNotificationThrottles
                .FirstOrDefault(x => x.RecipientUserId == recipientUserId && x.SenderUserId == senderUserId);

            if (throttle == null || (throttle.SentCount == 0 && throttle.MutedUntilUtc == null))
            {
                return;
            }

            throttle.SentCount = 0;
            throttle.MutedUntilUtc = null;
            throttle.ModifiedAt = DateTime.UtcNow;
            _context.SaveChanges();
        }
    }
}
