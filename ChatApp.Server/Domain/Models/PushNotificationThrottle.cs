using System.ComponentModel.DataAnnotations;

namespace ChatApp.Server.Domain.Models
{
    public class PushNotificationThrottle
    {
        public int Id { get; set; }

        [Required]
        public int RecipientUserId { get; set; }

        public User RecipientUser { get; set; } = null!;

        [Required]
        public int SenderUserId { get; set; }

        public User SenderUser { get; set; } = null!;

        [Required]
        public int SentCount { get; set; }

        public DateTime? MutedUntilUtc { get; set; }

        [Required]
        public DateTime CreatedAt { get; set; }

        [Required]
        public DateTime ModifiedAt { get; set; }
    }
}
