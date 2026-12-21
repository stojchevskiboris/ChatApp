using ChatApp.Server.Common.Helpers;
using ChatApp.Server.Domain.Enums;
using ChatApp.Server.Domain.Models;
using ChatApp.Server.Services.ViewModels.Groups;

namespace ChatApp.Server.Services.Mappers
{
    public static class GroupUserMapper
    {
        public static GroupUserViewModel MapToViewModel(this GroupUser groupUser)
        {
            if (groupUser == null)
                return null;

            var roleEnum = Enum.IsDefined(typeof(GroupRoleEnum), groupUser.Role)
                ? (GroupRoleEnum)groupUser.Role
                : GroupRoleEnum.Member;

            return new GroupUserViewModel
            {
                Id = groupUser.Id,
                UserId = groupUser.User?.Id ?? groupUser.UserId,
                GroupId = groupUser.Group?.Id ?? groupUser.GroupId,
                Role = groupUser.Role,
                RoleName = EnumHelper.GetEnumDescription(roleEnum),
                Username = groupUser.User?.Username ?? string.Empty,
                FirstName = groupUser.User?.FirstName ?? string.Empty,
                LastName = groupUser.User?.LastName ?? string.Empty,
                ProfilePicture = groupUser.User?.ProfilePicture?.Url,
                LastActive = groupUser.User?.LastActive ?? DateTime.MinValue,
                CreatedAt = groupUser.CreatedAt,
                ModifiedAt = groupUser.ModifiedAt
            };
        }

        public static List<GroupUserViewModel> MapToViewModelList(this List<GroupUser> groupUsers)
        {
            return groupUsers.Select(x => x.MapToViewModel()).ToList();
        }
    }
}
