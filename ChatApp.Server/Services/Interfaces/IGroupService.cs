using ChatApp.Server.Services.ViewModels.Groups;

namespace ChatApp.Server.Services.Interfaces
{
    public interface IGroupService
    {
        List<GroupViewModel> GetAllGroups();
        List<GroupViewModel> GetMyGroups();
        GroupViewModel GetGroupById(int id);
        GroupViewModel GetGroupDetails(int groupId);
        GroupViewModel CreateGroup(GroupViewModel model);
        GroupViewModel CreateGroupForCurrentUser(CreateGroupRequestModel model);
        GroupViewModel UpdateGroup(GroupViewModel model);
        GroupViewModel UpdateGroupDetails(UpdateGroupRequestModel model);
        bool UpdateGroupProfilePicture(int groupId, string url, long fileSize, string contentType);
        bool RemoveGroupProfilePicture(int groupId);
        GroupViewModel AddMembers(AddGroupMembersRequestModel model);
        GroupViewModel RemoveMember(int groupId, int userId);
        GroupViewModel UpdateMemberRole(UpdateGroupMemberRoleRequestModel model);
        (bool Deleted, List<int> RemainingMemberIds) LeaveGroup(int groupId);
        List<int> DeleteGroupByCurrentUser(int groupId);
        bool DeleteGroup(int id);
    }
}
