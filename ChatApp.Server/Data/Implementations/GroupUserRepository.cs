using ChatApp.Server.Data.Interfaces;
using ChatApp.Server.Data.Utils;
using ChatApp.Server.Domain.Models;
using Microsoft.EntityFrameworkCore;

namespace ChatApp.Server.Data.Implementations
{
    public class GroupUserRepository : Repository<GroupUser>, IGroupUserRepository
    {
        private readonly ChatAppDbContext _context;

        public GroupUserRepository(ChatAppDbContext context) : base(context)
        {
            _context = context;
        }

        public List<GroupUser> GetAllGroupUsers()
        {
            return _context.GroupUsers
                .Include(gu => gu.User)
                    .ThenInclude(u => u.ProfilePicture)
                .Include(gu => gu.Group)
                    .ThenInclude(g => g.ProfilePicture)
                .ToList();
        }

        public List<GroupUser> GetByGroupId(int groupId)
        {
            return _context.GroupUsers
                .Include(gu => gu.User)
                    .ThenInclude(u => u.ProfilePicture)
                .Include(gu => gu.Group)
                    .ThenInclude(g => g.ProfilePicture)
                .Where(gu => gu.GroupId == groupId)
                .OrderByDescending(gu => gu.Role)
                .ThenBy(gu => gu.User.FirstName)
                .ToList();
        }

        public List<GroupUser> GetByUserId(int userId)
        {
            return _context.GroupUsers
                .Include(gu => gu.Group)
                    .ThenInclude(g => g.ProfilePicture)
                .Where(gu => gu.UserId == userId)
                .ToList();
        }

        public GroupUser? GetByGroupAndUserId(int groupId, int userId)
        {
            return _context.GroupUsers
                .Include(gu => gu.User)
                    .ThenInclude(u => u.ProfilePicture)
                .Include(gu => gu.Group)
                    .ThenInclude(g => g.ProfilePicture)
                .FirstOrDefault(gu => gu.GroupId == groupId && gu.UserId == userId);
        }

        public List<int> GetUserIdsByGroupId(int groupId)
        {
            return _context.GroupUsers
                .AsNoTracking()
                .Where(gu => gu.GroupId == groupId)
                .Select(gu => gu.UserId)
                .ToList();
        }

        public List<int> GetGroupIdsByUserId(int userId)
        {
            return _context.GroupUsers
                .AsNoTracking()
                .Where(gu => gu.UserId == userId)
                .Select(gu => gu.GroupId)
                .ToList();
        }
    }
}
