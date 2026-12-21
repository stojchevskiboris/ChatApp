using ChatApp.Server.Data.Utils;
using ChatApp.Server.Domain.Models;

namespace ChatApp.Server.Data.Interfaces
{
    public interface IGroupUserRepository : IRepository<GroupUser>
    {
        public List<GroupUser> GetAllGroupUsers();
        public List<GroupUser> GetByGroupId(int groupId);
        public List<GroupUser> GetByUserId(int userId);
        public GroupUser? GetByGroupAndUserId(int groupId, int userId);
        public List<int> GetUserIdsByGroupId(int groupId);
        public List<int> GetGroupIdsByUserId(int userId);
    }
}
