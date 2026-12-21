using ChatApp.Server.Data.Utils;
using ChatApp.Server.Domain.Models;

namespace ChatApp.Server.Data.Interfaces
{
    public interface IGroupRepository : IRepository<Group>
    {
        List<Group> GetGroupsByUserId(int userId);
        Group? GetGroupWithDetails(int groupId);
    }
}
