using ChatApp.Server.Data.Interfaces;
using ChatApp.Server.Data.Utils;
using ChatApp.Server.Domain.Models;
using Microsoft.EntityFrameworkCore;

namespace ChatApp.Server.Data.Implementations
{
    public class GroupRepository : Repository<Group>, IGroupRepository
    {
        private readonly ChatAppDbContext _context;

        public GroupRepository(ChatAppDbContext context) : base(context)
        {
            _context = context;
        }

        public List<Group> GetGroupsByUserId(int userId)
        {
            return _context.Groups
                .Include(g => g.ProfilePicture)
                .Include(g => g.CreatedByUser)
                    .ThenInclude(u => u.ProfilePicture)
                .Include(g => g.GroupUsers)
                    .ThenInclude(gu => gu.User)
                        .ThenInclude(u => u.ProfilePicture)
                .Where(g => g.GroupUsers.Any(gu => gu.UserId == userId))
                .OrderByDescending(g => g.ModifiedAt)
                .ToList();
        }

        public Group? GetGroupWithDetails(int groupId)
        {
            return _context.Groups
                .Include(g => g.ProfilePicture)
                .Include(g => g.CreatedByUser)
                    .ThenInclude(u => u.ProfilePicture)
                .Include(g => g.GroupUsers)
                    .ThenInclude(gu => gu.User)
                        .ThenInclude(u => u.ProfilePicture)
                .FirstOrDefault(g => g.Id == groupId);
        }
    }
}
