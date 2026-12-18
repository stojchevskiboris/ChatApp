using ChatApp.Server.Data.Interfaces;
using ChatApp.Server.Data.Utils;
using ChatApp.Server.Domain.Models;

namespace ChatApp.Server.Data.Implementations
{
    public class UserPushSubscriptionRepository : Repository<UserPushSubscription>, IUserPushSubscriptionRepository
    {
        private readonly ChatAppDbContext _context;

        public UserPushSubscriptionRepository(ChatAppDbContext context) : base(context)
        {
            _context = context;
        }

        public List<string> GetSubscriberIdsByUserId(int userId)
        {
            return _context.UserPushSubscriptions
                .Where(x => x.UserId == userId)
                .Select(x => x.SubscriberId)
                .Distinct()
                .ToList();
        }

        public void UpsertSubscription(int userId, string subscriberId)
        {
            var normalizedId = subscriberId.Trim();
            var existing = _context.UserPushSubscriptions
                .FirstOrDefault(x => x.SubscriberId == normalizedId);

            if (existing != null)
            {
                existing.UserId = userId;
                existing.ModifiedAt = DateTime.UtcNow;
                _context.UserPushSubscriptions.Update(existing);
            }
            else
            {
                _context.UserPushSubscriptions.Add(new UserPushSubscription
                {
                    UserId = userId,
                    SubscriberId = normalizedId,
                    CreatedAt = DateTime.UtcNow,
                    ModifiedAt = DateTime.UtcNow
                });
            }

            _context.SaveChanges();
        }

        public void RemoveSubscription(int userId, string subscriberId)
        {
            var normalizedId = subscriberId.Trim();
            var existing = _context.UserPushSubscriptions
                .FirstOrDefault(x => x.UserId == userId && x.SubscriberId == normalizedId);

            if (existing != null)
            {
                _context.UserPushSubscriptions.Remove(existing);
                _context.SaveChanges();
            }
        }

        public void RemoveAllByUserId(int userId)
        {
            var existing = _context.UserPushSubscriptions
                .Where(x => x.UserId == userId)
                .ToList();

            if (existing.Count > 0)
            {
                _context.UserPushSubscriptions.RemoveRange(existing);
                _context.SaveChanges();
            }
        }
    }
}
