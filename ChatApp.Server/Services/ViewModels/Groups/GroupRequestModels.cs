namespace ChatApp.Server.Services.ViewModels.Groups
{
    public class CreateGroupRequestModel
    {
        public string Name { get; set; } = string.Empty;
        public string? Description { get; set; }
        public List<int> MemberIds { get; set; } = new List<int>();
    }

    public class UpdateGroupRequestModel
    {
        public int Id { get; set; }
        public string Name { get; set; } = string.Empty;
        public string? Description { get; set; }
    }

    public class AddGroupMembersRequestModel
    {
        public int GroupId { get; set; }
        public List<int> UserIds { get; set; } = new List<int>();
    }

    public class UpdateGroupMemberRoleRequestModel
    {
        public int GroupId { get; set; }
        public int UserId { get; set; }
        public int Role { get; set; }
    }

    public class GroupMemberActionRequestModel
    {
        public int GroupId { get; set; }
        public int UserId { get; set; }
    }
}
