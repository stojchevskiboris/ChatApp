using ChatApp.Server.Domain.Models;
using ChatApp.Server.Services.ViewModels.Groups;

namespace ChatApp.Server.Services.Mappers
{
    public static class GroupMapper
    {
        public static GroupViewModel MapToViewModel(this Group group, int? currentUserId = null, bool includeMembers = false)
        {
            if (group == null)
                return null;

            var groupUsers = group.GroupUsers?.ToList() ?? new List<GroupUser>();

            var model = new GroupViewModel
            {
                Id = group.Id,
                Name = group.Name,
                Description = group.Description,
                CreatedByUser = group.CreatedByUser?.MapToViewModel(),
                ProfilePicture = group.ProfilePicture?.Url,
                GroupUsersId = groupUsers.Select(x => x.UserId).ToList(),
                MemberCount = groupUsers.Count,
                CreatedAt = group.CreatedAt,
                ModifiedAt = group.ModifiedAt
            };

            if (currentUserId.HasValue)
            {
                model.CurrentUserRole = groupUsers.FirstOrDefault(x => x.UserId == currentUserId.Value)?.Role;
            }

            if (includeMembers && groupUsers.Any())
            {
                model.Members = groupUsers
                    .OrderByDescending(x => x.Role)
                    .ThenBy(x => x.User?.FirstName ?? string.Empty)
                    .ThenBy(x => x.User?.LastName ?? string.Empty)
                    .Select(x => x.MapToViewModel())
                    .ToList();
            }

            return model;
        }

        public static List<GroupViewModel> MapToViewModelList(this List<Group> groups, int? currentUserId = null, bool includeMembers = false)
        {
            return groups.Select(x => x.MapToViewModel(currentUserId, includeMembers)).ToList();
        }
    }
}
