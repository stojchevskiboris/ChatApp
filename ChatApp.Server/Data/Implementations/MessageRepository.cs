using ChatApp.Server.Data.Interfaces;
using ChatApp.Server.Data.Utils;
using ChatApp.Server.Domain.Enums;
using ChatApp.Server.Domain.Models;
using Microsoft.EntityFrameworkCore;

namespace ChatApp.Server.Data.Implementations
{
    public class MessageRepository : Repository<Message>, IMessageRepository
    {
        private readonly ChatAppDbContext _context;

        public MessageRepository(ChatAppDbContext context) : base(context)
        {
            _context = context;
        }

        public List<Message> GetMessagesSentOrReceivedByUser(int userId)
        {
            var messages = _context.Messages
                .Where(x => x.Recipient != null && x.Recipient.RecipientUser != null &&
                            x.Sender != null &&
                                ((x.Sender.Id == userId) ||
                                (x.Recipient.RecipientUser.Id == userId)) &&
                            x.IsDeleted == false)
                .OrderByDescending(x => x.CreatedAt)
                .ToList();

            return messages;
        }

        public List<Message> GetMessagesBySenderAndRecipient(int user1Id, int user2Id)
        {
            var messages = _context.Messages
                .Where(x => x.Recipient != null && x.Recipient.RecipientUser != null &&
                            x.Sender != null &&
                                ((x.Recipient.RecipientUser.Id == user1Id && x.Sender.Id == user2Id) ||
                                (x.Recipient.RecipientUser.Id == user2Id && x.Sender.Id == user1Id)) &&
                            x.IsDeleted == false)
                .OrderByDescending(x => x.CreatedAt)
                .ToList();

            return messages;
        }

        public List<Message> GetMessagesByGroupId(int groupId)
        {
            return _context.Messages
                .Include(x => x.Sender)
                    .ThenInclude(s => s.ProfilePicture)
                .Include(x => x.Recipient)
                    .ThenInclude(r => r.RecipientGroup)
                        .ThenInclude(g => g.ProfilePicture)
                .Include(x => x.MediaContent)
                .Where(x => x.Recipient != null &&
                            x.Recipient.RecipientTypeId == (int)RecipientTypeEnum.Group &&
                            x.Recipient.RecipientGroup != null &&
                            x.Recipient.RecipientGroup.Id == groupId &&
                            x.IsDeleted == false)
                .OrderByDescending(x => x.CreatedAt)
                .ToList();
        }

        public List<Message> GetLatestMessagesForGroups(List<int> groupIds)
        {
            if (groupIds == null || groupIds.Count == 0)
            {
                return new List<Message>();
            }

            return _context.Messages
                .Include(x => x.Sender)
                    .ThenInclude(s => s.ProfilePicture)
                .Include(x => x.Recipient)
                    .ThenInclude(r => r.RecipientGroup)
                        .ThenInclude(g => g.ProfilePicture)
                .Include(x => x.MediaContent)
                .Where(x => x.Recipient != null &&
                            x.Recipient.RecipientTypeId == (int)RecipientTypeEnum.Group &&
                            x.Recipient.RecipientGroup != null &&
                            groupIds.Contains(x.Recipient.RecipientGroup.Id) &&
                            x.IsDeleted == false)
                .OrderByDescending(x => x.CreatedAt)
                .ToList();
        }

        public void DeleteMessagesByRecipientId(int recipientId)
        {
            var messages = _context.Messages
                .Include(m => m.MediaContent)
                .Where(m => m.Recipient.Id == recipientId)
                .ToList();

            if (!messages.Any())
            {
                return;
            }

            // Break ParentMessage self-references before deleting
            foreach (var msg in messages)
            {
                if (msg.ParentMessage != null)
                {
                    msg.ParentMessage = null;
                }
            }

            var mediaItems = messages
                .Where(m => m.MediaContent != null)
                .Select(m => m.MediaContent!)
                .ToList();

            if (mediaItems.Any())
            {
                _context.Media.RemoveRange(mediaItems);
            }

            _context.Messages.RemoveRange(messages);
            _context.SaveChanges();
        }

        public void UpdateMessagesSeen(List<Message> messages, int seenByUserId)
        {
            if (messages == null || messages.Count == 0)
            {
                return;
            }

            _context.Messages
                .Where(m => messages.Select(x => x.Id)
                .Contains(m.Id) && m.Recipient.RecipientUser != null && m.Recipient.RecipientUser.Id == seenByUserId)
                .ExecuteUpdate(m => m.SetProperty(x => x.IsSeen, true));
        }
    }
}
