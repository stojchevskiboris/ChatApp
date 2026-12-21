using ChatApp.Server.Common.Exceptions;
using ChatApp.Server.Configs.Authentication;
using ChatApp.Server.Data.Interfaces;
using ChatApp.Server.Domain.Enums;
using ChatApp.Server.Domain.Models;
using ChatApp.Server.Services.Interfaces;
using ChatApp.Server.Services.Mappers;
using ChatApp.Server.Services.ViewModels.Groups;

namespace ChatApp.Server.Services.Implementations
{
    public class GroupService : IGroupService
    {
        private readonly IGroupRepository _groupRepository;
        private readonly IUserRepository _userRepository;
        private readonly IGroupUserRepository _groupUserRepository;
        private readonly IGroupUserService _groupUserService;
        private readonly IRecipientRepository _recipientRepository;
        private readonly IMessageRepository _messageRepository;
        private readonly IMediaRepository _mediaRepository;

        public GroupService(
            IGroupRepository groupRepository,
            IUserRepository userRepository,
            IGroupUserRepository groupUserRepository,
            IGroupUserService groupUserService,
            IRecipientRepository recipientRepository,
            IMessageRepository messageRepository,
            IMediaRepository mediaRepository)
        {
            _groupRepository = groupRepository;
            _userRepository = userRepository;
            _groupUserRepository = groupUserRepository;
            _groupUserService = groupUserService;
            _recipientRepository = recipientRepository;
            _messageRepository = messageRepository;
            _mediaRepository = mediaRepository;
        }

        public List<GroupViewModel> GetAllGroups()
        {
            return _groupRepository.GetAll()
                .ToList()
                .MapToViewModelList();
        }

        public List<GroupViewModel> GetMyGroups()
        {
            var currentUserId = Context.GetCurrentUserId();
            if (currentUserId <= 0)
            {
                throw new CustomException("Unauthorized");
            }

            var groups = _groupRepository.GetGroupsByUserId(currentUserId);
            return groups.MapToViewModelList(currentUserId, includeMembers: false);
        }

        public GroupViewModel GetGroupById(int id)
        {
            var group = GetGroupDomainById(id);
            return group.MapToViewModel();
        }

        public GroupViewModel GetGroupDetails(int groupId)
        {
            var currentUserId = Context.GetCurrentUserId();
            var group = _groupRepository.GetGroupWithDetails(groupId);
            if (group == null)
            {
                throw new CustomException($"No group found with id: {groupId}");
            }

            var currentUser = _userRepository.Get(currentUserId);
            var isAppAdmin = currentUser != null && currentUser.Role == (int)UserRoleEnum.Admin;
            var isMember = group.GroupUsers.Any(gu => gu.UserId == currentUserId);

            if (!isMember && !isAppAdmin)
            {
                throw new CustomException("You are not a member of this group");
            }

            return group.MapToViewModel(currentUserId, includeMembers: true);
        }

        public GroupViewModel CreateGroup(GroupViewModel model)
        {
            if (model.CreatedByUser == null || model.CreatedByUser.Id == 0)
            {
                throw new CustomException("Invalid parameters");
            }

            var createdByUser = _userRepository.Get(model.CreatedByUser.Id);
            if (createdByUser == null)
            {
                throw new CustomException("Nonexisting user");
            }

            var now = DateTime.UtcNow;
            var group = new Group
            {
                Name = model.Name?.Trim() ?? string.Empty,
                Description = model.Description?.Trim(),
                CreatedByUser = createdByUser,
                CreatedByUserId = createdByUser.Id,
                CreatedAt = now,
                ModifiedAt = now
            };

            var newGroup = _groupRepository.Create(group);

            EnsureGroupRecipient(newGroup);

            _groupUserService.CreateGroupUser(new GroupUserViewModel
            {
                GroupId = newGroup.Id,
                UserId = createdByUser.Id,
                Role = (int)GroupRoleEnum.Owner,
                CreatedAt = now,
                ModifiedAt = now
            });

            return _groupRepository.GetGroupWithDetails(newGroup.Id)!.MapToViewModel(createdByUser.Id, includeMembers: true);
        }

        public GroupViewModel CreateGroupForCurrentUser(CreateGroupRequestModel model)
        {
            var currentUserId = Context.GetCurrentUserId();
            var createdByUser = _userRepository.Get(currentUserId);
            if (createdByUser == null)
            {
                throw new CustomException("Nonexisting user");
            }

            var trimmedName = model?.Name?.Trim();
            if (string.IsNullOrWhiteSpace(trimmedName))
            {
                throw new CustomException("Group name is required");
            }

            var now = DateTime.UtcNow;
            var group = new Group
            {
                Name = trimmedName,
                Description = string.IsNullOrWhiteSpace(model!.Description) ? null : model.Description.Trim(),
                CreatedByUser = createdByUser,
                CreatedByUserId = createdByUser.Id,
                CreatedAt = now,
                ModifiedAt = now
            };

            var newGroup = _groupRepository.Create(group);

            EnsureGroupRecipient(newGroup);

            // Creator is always Owner
            _groupUserRepository.Create(new GroupUser
            {
                GroupId = newGroup.Id,
                UserId = createdByUser.Id,
                Role = (int)GroupRoleEnum.Owner,
                CreatedAt = now,
                ModifiedAt = now
            });

            // Add selected unique valid members
            var memberIds = (model.MemberIds ?? new List<int>())
                .Where(id => id > 0 && id != currentUserId)
                .Distinct()
                .ToList();

            foreach (var memberId in memberIds)
            {
                var member = _userRepository.Get(memberId);
                if (member != null)
                {
                    _groupUserRepository.Create(new GroupUser
                    {
                        GroupId = newGroup.Id,
                        UserId = member.Id,
                        Role = (int)GroupRoleEnum.Member,
                        CreatedAt = now,
                        ModifiedAt = now
                    });
                }
            }

            return _groupRepository.GetGroupWithDetails(newGroup.Id)!.MapToViewModel(currentUserId, includeMembers: true);
        }

        public GroupViewModel UpdateGroup(GroupViewModel model)
        {
            var group = GetGroupDomainById(model.Id);
            group.Name = model.Name?.Trim() ?? group.Name;
            group.Description = model.Description?.Trim();
            group.ModifiedAt = DateTime.UtcNow;
            _groupRepository.Update(group);
            return group.MapToViewModel();
        }

        public GroupViewModel UpdateGroupDetails(UpdateGroupRequestModel model)
        {
            var currentUserId = Context.GetCurrentUserId();
            if (model == null || model.Id <= 0)
            {
                throw new CustomException("Invalid parameters");
            }

            var trimmedName = model.Name?.Trim();
            if (string.IsNullOrWhiteSpace(trimmedName))
            {
                throw new CustomException("Group name is required");
            }

            var currentMembership = RequireRole(model.Id, currentUserId, GroupRoleEnum.Admin);

            var group = GetGroupDomainById(model.Id);
            group.Name = trimmedName;
            group.Description = string.IsNullOrWhiteSpace(model.Description) ? null : model.Description.Trim();
            group.ModifiedAt = DateTime.UtcNow;
            _groupRepository.Update(group);

            return _groupRepository.GetGroupWithDetails(model.Id)!.MapToViewModel(currentUserId, includeMembers: true);
        }

        public bool UpdateGroupProfilePicture(int groupId, string url, long fileSize, string contentType)
        {
            var currentUserId = Context.GetCurrentUserId();
            RequireRole(groupId, currentUserId, GroupRoleEnum.Admin);

            var group = _groupRepository.GetGroupWithDetails(groupId);
            if (group == null)
            {
                throw new CustomException($"No group found with id: {groupId}");
            }

            var now = DateTime.UtcNow;
            var media = new Media
            {
                Url = url,
                FileType = contentType,
                FileSize = (int)fileSize,
                CreatedAt = now,
                ModifiedAt = now
            };

            _mediaRepository.Create(media);
            group.ProfilePicture = media;
            group.ModifiedAt = now;
            _groupRepository.Update(group);
            return true;
        }

        public bool RemoveGroupProfilePicture(int groupId)
        {
            var currentUserId = Context.GetCurrentUserId();
            RequireRole(groupId, currentUserId, GroupRoleEnum.Admin);

            var group = _groupRepository.GetGroupWithDetails(groupId);
            if (group == null)
            {
                throw new CustomException($"No group found with id: {groupId}");
            }

            group.ProfilePicture = null;
            group.ModifiedAt = DateTime.UtcNow;
            _groupRepository.Update(group);
            return true;
        }

        public GroupViewModel AddMembers(AddGroupMembersRequestModel model)
        {
            var currentUserId = Context.GetCurrentUserId();
            if (model == null || model.GroupId <= 0)
            {
                throw new CustomException("Invalid parameters");
            }

            RequireRole(model.GroupId, currentUserId, GroupRoleEnum.Admin);

            var group = _groupRepository.GetGroupWithDetails(model.GroupId);
            if (group == null)
            {
                throw new CustomException($"No group found with id: {model.GroupId}");
            }

            var existingUserIds = group.GroupUsers.Select(gu => gu.UserId).ToHashSet();
            var toAdd = (model.UserIds ?? new List<int>())
                .Where(id => id > 0 && !existingUserIds.Contains(id))
                .Distinct()
                .ToList();

            var now = DateTime.UtcNow;
            foreach (var userId in toAdd)
            {
                var user = _userRepository.Get(userId);
                if (user != null)
                {
                    _groupUserRepository.Create(new GroupUser
                    {
                        GroupId = model.GroupId,
                        UserId = user.Id,
                        Role = (int)GroupRoleEnum.Member,
                        CreatedAt = now,
                        ModifiedAt = now
                    });
                }
            }

            if (toAdd.Any())
            {
                group.ModifiedAt = now;
                _groupRepository.Update(group);
            }

            return _groupRepository.GetGroupWithDetails(model.GroupId)!.MapToViewModel(currentUserId, includeMembers: true);
        }

        public GroupViewModel RemoveMember(int groupId, int userId)
        {
            var currentUserId = Context.GetCurrentUserId();
            var actorMembership = RequireRole(groupId, currentUserId, GroupRoleEnum.Admin);

            var targetMembership = _groupUserRepository.GetByGroupAndUserId(groupId, userId);
            if (targetMembership == null)
            {
                throw new CustomException("User is not a member of this group");
            }

            if (targetMembership.Role == (int)GroupRoleEnum.Owner)
            {
                throw new CustomException("Cannot remove the group owner");
            }

            // Only Owner can remove an Admin
            if (targetMembership.Role == (int)GroupRoleEnum.Admin && actorMembership.Role != (int)GroupRoleEnum.Owner)
            {
                throw new CustomException("Only the group owner can remove an admin");
            }

            _groupUserRepository.Delete(targetMembership.Id);

            var group = GetGroupDomainById(groupId);
            group.ModifiedAt = DateTime.UtcNow;
            _groupRepository.Update(group);

            return _groupRepository.GetGroupWithDetails(groupId)!.MapToViewModel(currentUserId, includeMembers: true);
        }

        public GroupViewModel UpdateMemberRole(UpdateGroupMemberRoleRequestModel model)
        {
            var currentUserId = Context.GetCurrentUserId();
            if (model == null || model.GroupId <= 0 || model.UserId <= 0)
            {
                throw new CustomException("Invalid parameters");
            }

            if (!Enum.IsDefined(typeof(GroupRoleEnum), model.Role))
            {
                throw new CustomException("Invalid role");
            }

            var actorMembership = RequireRole(model.GroupId, currentUserId, GroupRoleEnum.Owner);

            var targetMembership = _groupUserRepository.GetByGroupAndUserId(model.GroupId, model.UserId);
            if (targetMembership == null)
            {
                throw new CustomException("User is not a member of this group");
            }

            var now = DateTime.UtcNow;

            if (model.Role == (int)GroupRoleEnum.Owner)
            {
                // Transfer ownership
                if (targetMembership.UserId != actorMembership.UserId)
                {
                    actorMembership.Role = (int)GroupRoleEnum.Admin;
                    actorMembership.ModifiedAt = now;
                    _groupUserRepository.Update(actorMembership);

                    targetMembership.Role = (int)GroupRoleEnum.Owner;
                    targetMembership.ModifiedAt = now;
                    _groupUserRepository.Update(targetMembership);
                }
            }
            else
            {
                if (targetMembership.UserId == actorMembership.UserId)
                {
                    throw new CustomException("Transfer ownership to another member before changing your own role");
                }

                targetMembership.Role = model.Role;
                targetMembership.ModifiedAt = now;
                _groupUserRepository.Update(targetMembership);
            }

            var group = GetGroupDomainById(model.GroupId);
            group.ModifiedAt = now;
            _groupRepository.Update(group);

            return _groupRepository.GetGroupWithDetails(model.GroupId)!.MapToViewModel(currentUserId, includeMembers: true);
        }

        public (bool Deleted, List<int> RemainingMemberIds) LeaveGroup(int groupId)
        {
            var currentUserId = Context.GetCurrentUserId();
            var membership = _groupUserRepository.GetByGroupAndUserId(groupId, currentUserId);
            if (membership == null)
            {
                throw new CustomException("You are not a member of this group");
            }

            var allMembers = _groupUserRepository.GetByGroupId(groupId);
            var others = allMembers.Where(m => m.UserId != currentUserId).ToList();

            if (!others.Any())
            {
                DeleteGroupInternal(groupId);
                return (true, new List<int>());
            }

            // If owner is leaving, promote oldest Admin or oldest Member to Owner
            if (membership.Role == (int)GroupRoleEnum.Owner)
            {
                var successor = others
                    .OrderByDescending(m => m.Role)
                    .ThenBy(m => m.CreatedAt)
                    .First();
                successor.Role = (int)GroupRoleEnum.Owner;
                successor.ModifiedAt = DateTime.UtcNow;
                _groupUserRepository.Update(successor);
            }

            _groupUserRepository.Delete(membership.Id);

            var group = GetGroupDomainById(groupId);
            group.ModifiedAt = DateTime.UtcNow;
            _groupRepository.Update(group);

            return (false, others.Select(m => m.UserId).ToList());
        }

        public List<int> DeleteGroupByCurrentUser(int groupId)
        {
            var currentUserId = Context.GetCurrentUserId();
            RequireRole(groupId, currentUserId, GroupRoleEnum.Owner);

            var memberIds = _groupUserRepository.GetUserIdsByGroupId(groupId);
            DeleteGroupInternal(groupId);
            return memberIds;
        }

        public bool DeleteGroup(int id)
        {
            GetGroupDomainById(id);
            DeleteGroupInternal(id);
            return _groupRepository.Get(id) == null;
        }

        private void DeleteGroupInternal(int groupId)
        {
            // Delete messages and recipient referencing this group
            var recipient = _recipientRepository.GetByGroupId(groupId);
            if (recipient != null)
            {
                _messageRepository.DeleteMessagesByRecipientId(recipient.Id);
                _recipientRepository.Delete(recipient.Id);
            }

            // Delete all group memberships
            _groupUserService.DeleteUsersByGroupId(groupId);

            // Delete group
            _groupRepository.Delete(groupId);
        }

        private Recipient EnsureGroupRecipient(Group group)
        {
            var recipient = _recipientRepository.GetByGroupId(group.Id);
            if (recipient == null)
            {
                recipient = new Recipient
                {
                    RecipientGroup = group,
                    RecipientTypeId = (int)RecipientTypeEnum.Group,
                    CreatedAt = DateTime.UtcNow,
                    ModifiedAt = DateTime.UtcNow
                };
                return _recipientRepository.Create(recipient);
            }
            return recipient;
        }

        private GroupUser RequireRole(int groupId, int userId, GroupRoleEnum minimumRole)
        {
            var membership = _groupUserRepository.GetByGroupAndUserId(groupId, userId);
            if (membership == null)
            {
                throw new CustomException("You are not a member of this group");
            }

            if (membership.Role < (int)minimumRole)
            {
                throw new CustomException($"You need {minimumRole} permissions to perform this action");
            }

            return membership;
        }

        private Group GetGroupDomainById(int id)
        {
            var group = _groupRepository.Get(id);
            if (group == null)
            {
                throw new CustomException($"No group found with id: {id}");
            }

            return group;
        }
    }
}
