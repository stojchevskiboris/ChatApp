using ChatApp.Server.Services.ViewModels.Users;

namespace ChatApp.Server.Services.ViewModels.Groups
{
    public class GroupViewModel
    {
        public int Id { get; set; }

        public string Name { get; set; } = string.Empty;

        public string? Description { get; set; }

        public UserViewModel? CreatedByUser { get; set; }

        public string? ProfilePicture { get; set; }

        public List<int> GroupUsersId { get; set; } = new List<int>();

        public List<GroupUserViewModel> Members { get; set; } = new List<GroupUserViewModel>();

        public int MemberCount { get; set; }

        public int? CurrentUserRole { get; set; }

        public DateTime CreatedAt { get; set; }

        public DateTime ModifiedAt { get; set; }
    }
}
