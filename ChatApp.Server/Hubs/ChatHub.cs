using ChatApp.Server.Services.Interfaces;
using ChatApp.Server.Services.ViewModels.Messages;
using Microsoft.AspNetCore.SignalR;

namespace ChatApp.Server.Hubs
{
    public class ChatHub : Hub
    {
        private readonly IDictionary<string, int> _connection;
        private readonly IUserService _userService;
        private readonly IGroupUserService _groupUserService;
        private readonly ILogger<ChatHub> _logger;

        public ChatHub(
            IDictionary<string, int> connection,
            IUserService userService,
            IGroupUserService groupUserService,
            ILogger<ChatHub> logger)
        {
            _connection = connection;
            _userService = userService;
            _groupUserService = groupUserService;
            _logger = logger;
        }

        public override async Task OnConnectedAsync()
        {
            var httpContext = Context.GetHttpContext();
            var userIdString = httpContext?.Request.Query["userId"];

            if (int.TryParse(userIdString, out int userId))
            {
                _connection[Context.ConnectionId] = userId;
            }

            var currentUser = _userService.GetCurrentUserDetailsOrDefault(userIdString);
            var connectionIds = _connection.Where(x => x.Value == userId).Select(x => x.Key).ToList();
            await Clients.AllExcept(connectionIds).SendAsync("Join", Context.ConnectionId, currentUser);
        }

        public override Task OnDisconnectedAsync(Exception? exception)
        {
            _connection.Remove(Context.ConnectionId);
            return base.OnDisconnectedAsync(exception);
        }

        public async Task SendMessage(int userFromId, int userToId, MessageViewModel message)
        {
            var connectionIds = _connection.Where(x => x.Value == userToId).Select(x => x.Key).ToList();
            if (connectionIds.Any())
            {
                await Clients.Clients(connectionIds).SendAsync("ReceiveMessage", userFromId, message);
            }
        }

        public async Task DeleteMessage(int userFromId, int userToId, int messageId)
        {
            var connectionIds = _connection.Where(x => x.Value == userToId).Select(x => x.Key).ToList();
            if (connectionIds.Any())
            {
                await Clients.Clients(connectionIds).SendAsync("DeletedMessage", userFromId, messageId);
            }
        }

        public async Task SetMessageSeen(int userFromId, int userToId, int messageId)
        {
            var connectionIds = _connection.Where(x => x.Value == userToId).Select(x => x.Key).ToList();
            if (connectionIds.Any())
            {
                await Clients.Clients(connectionIds).SendAsync("SeenMessage", userFromId, messageId);
            }
        }

        public async Task Typing(int userFromId, int userToId)
        {
            var connectionIds = _connection.Where(x => x.Value == userToId).Select(x => x.Key).ToList();
            if (connectionIds.Any())
            {
                await Clients.Clients(connectionIds).SendAsync("OnUserTyping", userFromId);
            }
        }

        public async Task NewRequest(int userToId)
        {
            var connectionIds = _connection.Where(x => x.Value == userToId).Select(x => x.Key).ToList();
            if (connectionIds.Any())
            {
                await Clients.Clients(connectionIds).SendAsync("OnNewRequest");
            }
        }

        #region Group Hub Methods

        public async Task SendGroupMessage(int groupId, MessageViewModel message)
        {
            if (groupId <= 0 || message == null)
            {
                return;
            }

            var memberIds = _groupUserService.GetUserIdsByGroupId(groupId);
            if (!memberIds.Contains(message.SenderId))
            {
                return;
            }

            var sender = _userService.GetCurrentUserDetailsOrDefault(message.SenderId.ToString());
            if (sender != null)
            {
                message.SenderFirstName = sender.FirstName;
                message.SenderLastName = sender.LastName;
                message.SenderUsername = sender.Username;
                message.SenderProfilePicture = sender.ProfilePicture;
            }

            message.IsGroupMessage = true;
            message.GroupId = groupId;
            message.RecipientId = groupId;

            var connectionIds = GetGroupConnectionIds(memberIds, excludeUserId: message.SenderId);
            if (connectionIds.Any())
            {
                await Clients.Clients(connectionIds).SendAsync("ReceiveGroupMessage", groupId, message);
            }
        }

        public async Task DeleteGroupMessage(int groupId, int messageId)
        {
            if (groupId <= 0 || messageId <= 0)
            {
                return;
            }

            var callerUserId = _connection.TryGetValue(Context.ConnectionId, out var uid) ? uid : 0;
            var memberIds = _groupUserService.GetUserIdsByGroupId(groupId);
            if (callerUserId > 0 && !memberIds.Contains(callerUserId))
            {
                return;
            }

            var connectionIds = GetGroupConnectionIds(memberIds, excludeUserId: callerUserId);
            if (connectionIds.Any())
            {
                await Clients.Clients(connectionIds).SendAsync("DeletedGroupMessage", groupId, messageId);
            }
        }

        public async Task GroupTyping(int groupId, int userFromId)
        {
            if (groupId <= 0 || userFromId <= 0)
            {
                return;
            }

            var memberIds = _groupUserService.GetUserIdsByGroupId(groupId);
            if (!memberIds.Contains(userFromId))
            {
                return;
            }

            var sender = _userService.GetCurrentUserDetailsOrDefault(userFromId.ToString());
            var senderName = sender != null
                ? $"{sender.FirstName} {sender.LastName}".Trim()
                : "Someone";
            if (string.IsNullOrWhiteSpace(senderName) && sender != null)
            {
                senderName = sender.Username;
            }

            var senderProfilePicture = sender?.ProfilePicture ?? string.Empty;

            var connectionIds = GetGroupConnectionIds(memberIds, excludeUserId: userFromId);
            if (connectionIds.Any())
            {
                await Clients.Clients(connectionIds).SendAsync("OnGroupUserTyping", groupId, userFromId, senderName, senderProfilePicture);
            }
        }

        private List<string> GetGroupConnectionIds(List<int> memberIds, int excludeUserId = 0)
        {
            return _connection
                .Where(x => memberIds.Contains(x.Value) && (excludeUserId == 0 || x.Value != excludeUserId))
                .Select(x => x.Key)
                .ToList();
        }

        #endregion
    }
}
