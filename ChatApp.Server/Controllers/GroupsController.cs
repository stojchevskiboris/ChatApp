using ChatApp.Server.Common.Exceptions;
using ChatApp.Server.Configs.Authentication;
using ChatApp.Server.Hubs;
using ChatApp.Server.Services.Interfaces;
using ChatApp.Server.Services.ViewModels.Common;
using ChatApp.Server.Services.ViewModels.Groups;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.SignalR;

namespace ChatApp.Server.Controllers
{
    [Route("api/[controller]")]
    [ApiController]
    public class GroupsController : ControllerBase
    {
        private readonly IGroupService _groupService;
        private readonly IGroupUserService _groupUserService;
        private readonly IFirebaseStorageService _firebaseStorageService;
        private readonly IHubContext<ChatHub> _hubContext;
        private readonly IDictionary<string, int> _connection;

        public GroupsController(
            IGroupService groupService,
            IGroupUserService groupUserService,
            IFirebaseStorageService firebaseStorageService,
            IHubContext<ChatHub> hubContext,
            IDictionary<string, int> connection)
        {
            _groupService = groupService;
            _groupUserService = groupUserService;
            _firebaseStorageService = firebaseStorageService;
            _hubContext = hubContext;
            _connection = connection;
        }

        [HttpGet("GetAllGroups")]
        [Authorize]
        public List<GroupViewModel> GetAllGroups()
        {
            return _groupService.GetAllGroups();
        }

        [HttpGet("GetMyGroups")]
        [Authorize]
        public IActionResult GetMyGroups()
        {
            try
            {
                return Ok(_groupService.GetMyGroups());
            }
            catch (CustomException ex)
            {
                return BadRequest(new { message = ex.Message });
            }
        }

        [HttpPost("GetGroupById")]
        [Authorize]
        public GroupViewModel GetGroupById(int id)
        {
            if (id == 0)
            {
                throw new CustomException("Invalid parameters");
            }
            return _groupService.GetGroupById(id);
        }

        [HttpPost("GetGroupDetails")]
        [Authorize]
        public IActionResult GetGroupDetails(HttpRequestIdModel model)
        {
            try
            {
                if (model == null || model.Id <= 0)
                {
                    return BadRequest(new { message = "Invalid group id" });
                }
                return Ok(_groupService.GetGroupDetails(model.Id));
            }
            catch (CustomException ex)
            {
                return BadRequest(new { message = ex.Message });
            }
        }

        [HttpPost("CreateGroup")]
        [Authorize]
        public GroupViewModel CreateGroup(GroupViewModel model)
        {
            return _groupService.CreateGroup(model);
        }

        [HttpPost("CreateNewGroup")]
        [Authorize]
        public async Task<IActionResult> CreateNewGroup(CreateGroupRequestModel model)
        {
            try
            {
                var created = _groupService.CreateGroupForCurrentUser(model);
                await NotifyUsersGroupUpdated(created.Id, created.GroupUsersId, created.Name);
                return Ok(created);
            }
            catch (CustomException ex)
            {
                return BadRequest(new { message = ex.Message });
            }
        }

        [HttpPost("UpdateGroup")]
        [Authorize]
        public GroupViewModel UpdateGroup(GroupViewModel model)
        {
            return _groupService.UpdateGroup(model);
        }

        [HttpPost("UpdateGroupDetails")]
        [Authorize]
        public async Task<IActionResult> UpdateGroupDetails(UpdateGroupRequestModel model)
        {
            try
            {
                var updated = _groupService.UpdateGroupDetails(model);
                await NotifyUsersGroupUpdated(updated.Id, updated.GroupUsersId, updated.Name);
                return Ok(updated);
            }
            catch (CustomException ex)
            {
                return BadRequest(new { message = ex.Message });
            }
        }

        [HttpPost("UploadGroupPicture")]
        [Authorize]
        public async Task<IActionResult> UploadGroupPicture([FromQuery] int groupId, IFormFile file)
        {
            try
            {
                if (groupId <= 0)
                {
                    return BadRequest(new { message = "Invalid group id" });
                }

                if (file == null || file.Length == 0)
                {
                    return BadRequest(new { message = "No file uploaded" });
                }

                var imageUrl = await _firebaseStorageService.UploadGroupAvatarFileAsync(file, groupId);
                if (string.IsNullOrEmpty(imageUrl))
                {
                    return StatusCode(500, new { message = "Failed to upload group picture" });
                }

                var saved = _groupService.UpdateGroupProfilePicture(groupId, imageUrl, file.Length, file.ContentType);
                if (saved)
                {
                    var memberIds = _groupUserService.GetUserIdsByGroupId(groupId);
                    await NotifyUsersGroupUpdated(groupId, memberIds, null);
                    return Ok(new { url = imageUrl });
                }

                return StatusCode(500, new { message = "Failed to save group picture" });
            }
            catch (CustomException ex)
            {
                return BadRequest(new { message = ex.Message });
            }
        }

        [HttpPost("RemoveGroupPicture")]
        [Authorize]
        public async Task<IActionResult> RemoveGroupPicture(HttpRequestIdModel model)
        {
            try
            {
                if (model == null || model.Id <= 0)
                {
                    return BadRequest(new { message = "Invalid group id" });
                }

                var removed = _groupService.RemoveGroupProfilePicture(model.Id);
                if (removed)
                {
                    var memberIds = _groupUserService.GetUserIdsByGroupId(model.Id);
                    await NotifyUsersGroupUpdated(model.Id, memberIds, null);
                    return Ok(true);
                }

                return StatusCode(500);
            }
            catch (CustomException ex)
            {
                return BadRequest(new { message = ex.Message });
            }
        }

        [HttpPost("AddMembers")]
        [Authorize]
        public async Task<IActionResult> AddMembers(AddGroupMembersRequestModel model)
        {
            try
            {
                var updated = _groupService.AddMembers(model);
                await NotifyUsersGroupUpdated(updated.Id, updated.GroupUsersId, updated.Name);
                return Ok(updated);
            }
            catch (CustomException ex)
            {
                return BadRequest(new { message = ex.Message });
            }
        }

        [HttpPost("RemoveMember")]
        [Authorize]
        public async Task<IActionResult> RemoveMember(GroupMemberActionRequestModel model)
        {
            try
            {
                if (model == null || model.GroupId <= 0 || model.UserId <= 0)
                {
                    return BadRequest(new { message = "Invalid parameters" });
                }

                var updated = _groupService.RemoveMember(model.GroupId, model.UserId);
                await NotifyUsersGroupUpdated(updated.Id, updated.GroupUsersId, updated.Name);
                await NotifyUsersGroupRemoved(model.GroupId, new List<int> { model.UserId });
                return Ok(updated);
            }
            catch (CustomException ex)
            {
                return BadRequest(new { message = ex.Message });
            }
        }

        [HttpPost("UpdateMemberRole")]
        [Authorize]
        public async Task<IActionResult> UpdateMemberRole(UpdateGroupMemberRoleRequestModel model)
        {
            try
            {
                var updated = _groupService.UpdateMemberRole(model);
                await NotifyUsersGroupUpdated(updated.Id, updated.GroupUsersId, updated.Name);
                return Ok(updated);
            }
            catch (CustomException ex)
            {
                return BadRequest(new { message = ex.Message });
            }
        }

        [HttpPost("LeaveGroup")]
        [Authorize]
        public async Task<IActionResult> LeaveGroup(HttpRequestIdModel model)
        {
            try
            {
                if (model == null || model.Id <= 0)
                {
                    return BadRequest(new { message = "Invalid group id" });
                }

                var currentUserId = Context.GetCurrentUserId();
                var (deleted, remainingMemberIds) = _groupService.LeaveGroup(model.Id);

                if (deleted)
                {
                    await NotifyUsersGroupDeleted(model.Id, new List<int> { currentUserId });
                }
                else
                {
                    await NotifyUsersGroupUpdated(model.Id, remainingMemberIds, null);
                    await NotifyUsersGroupRemoved(model.Id, new List<int> { currentUserId });
                }

                return Ok(true);
            }
            catch (CustomException ex)
            {
                return BadRequest(new { message = ex.Message });
            }
        }

        [HttpPost("DeleteMyGroup")]
        [Authorize]
        public async Task<IActionResult> DeleteMyGroup(HttpRequestIdModel model)
        {
            try
            {
                if (model == null || model.Id <= 0)
                {
                    return BadRequest(new { message = "Invalid group id" });
                }

                var memberIds = _groupService.DeleteGroupByCurrentUser(model.Id);
                await NotifyUsersGroupDeleted(model.Id, memberIds);
                return Ok(true);
            }
            catch (CustomException ex)
            {
                return BadRequest(new { message = ex.Message });
            }
        }

        [HttpPost("DeleteGroup")]
        [Authorize]
        public bool DeleteGroup(int groupId)
        {
            return _groupService.DeleteGroup(groupId);
        }

        private async Task NotifyUsersGroupUpdated(int groupId, List<int> userIds, string? groupName)
        {
            var connectionIds = _connection
                .Where(x => userIds.Contains(x.Value))
                .Select(x => x.Key)
                .ToList();

            if (connectionIds.Any())
            {
                await _hubContext.Clients.Clients(connectionIds).SendAsync("GroupUpdated", groupId, groupName);
            }
        }

        private async Task NotifyUsersGroupRemoved(int groupId, List<int> userIds)
        {
            var connectionIds = _connection
                .Where(x => userIds.Contains(x.Value))
                .Select(x => x.Key)
                .ToList();

            if (connectionIds.Any())
            {
                await _hubContext.Clients.Clients(connectionIds).SendAsync("RemovedFromGroup", groupId);
            }
        }

        private async Task NotifyUsersGroupDeleted(int groupId, List<int> userIds)
        {
            var connectionIds = _connection
                .Where(x => userIds.Contains(x.Value))
                .Select(x => x.Key)
                .ToList();

            if (connectionIds.Any())
            {
                await _hubContext.Clients.Clients(connectionIds).SendAsync("GroupDeleted", groupId);
            }
        }
    }
}
