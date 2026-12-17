using System.ComponentModel.DataAnnotations;

namespace ChatApp.Server.Domain.Models
{
    public class UserPushSubscription
    {
        public int Id { get; set; }

        [Required]
        public int UserId { get; set; }

        public User User { get; set; } = null!;

        [Required]
        [MaxLength(255)]
        public string SubscriberId { get; set; } = string.Empty;

        [Required]
        public DateTime CreatedAt { get; set; }

        [Required]
        public DateTime ModifiedAt { get; set; }
    }
}
