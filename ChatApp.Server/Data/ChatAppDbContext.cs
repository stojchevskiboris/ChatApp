using ChatApp.Server.Domain.Models;
using Microsoft.EntityFrameworkCore;

namespace ChatApp.Server.Data
{
    public class ChatAppDbContext : DbContext
    {
        public ChatAppDbContext(DbContextOptions<ChatAppDbContext> options) : base(options)
        {
        }

        public DbSet<User> Users { get; set; }
        public DbSet<Group> Groups { get; set; }
        public DbSet<GroupUser> GroupUsers { get; set; }
        public DbSet<Message> Messages { get; set; }
        public DbSet<Media> Media { get; set; }
        public DbSet<Recipient> Recipients { get; set; }
        public DbSet<Request> Requests { get; set; }
        public DbSet<UserPushSubscription> UserPushSubscriptions { get; set; }
        public DbSet<PushNotificationThrottle> PushNotificationThrottles { get; set; }

        protected override void OnModelCreating(ModelBuilder modelBuilder)
        {
            // Message relationships
            modelBuilder.Entity<Message>()
                .HasOne(e => e.Sender)
                .WithMany()
                .OnDelete(DeleteBehavior.Restrict);

            modelBuilder.Entity<Message>()
                .HasOne(c => c.ParentMessage)
                .WithMany()
                .OnDelete(DeleteBehavior.Restrict);

            // GroupUser relationships
            modelBuilder.Entity<GroupUser>()
                .HasOne(gu => gu.Group)
                .WithMany(g => g.GroupUsers)
                .HasForeignKey(gu => gu.GroupId)
                .OnDelete(DeleteBehavior.Restrict);

            modelBuilder.Entity<GroupUser>()
                .HasOne(gu => gu.User)
                .WithMany()
                .HasForeignKey(gu => gu.UserId)
                .OnDelete(DeleteBehavior.Restrict);

            modelBuilder.Entity<GroupUser>()
                .HasIndex(gu => new { gu.GroupId, gu.UserId })
                .IsUnique();

            // UserContact relationships
            modelBuilder.Entity<UserContact>()
                .HasOne(uc => uc.User)
                .WithMany(u => u.Contacts)
                .HasForeignKey(uc => uc.UserId)
                .OnDelete(DeleteBehavior.Cascade);

            modelBuilder.Entity<UserContact>()
                .HasOne(uc => uc.Contact)
                .WithMany()
                .HasForeignKey(uc => uc.ContactId)
                .OnDelete(DeleteBehavior.Restrict);

            // Requests relationships
            modelBuilder.Entity<Request>()
                .HasOne(r => r.UserFrom)
                .WithMany()
                .HasForeignKey(r => r.UserFromId)
                .OnDelete(DeleteBehavior.Restrict);

            modelBuilder.Entity<Request>()
                .HasOne(r => r.UserTo)
                .WithMany()
                .HasForeignKey(r => r.UserToId)
                .OnDelete(DeleteBehavior.Restrict);

            // UserPushSubscription relationships
            modelBuilder.Entity<UserPushSubscription>()
                .HasOne(ups => ups.User)
                .WithMany()
                .HasForeignKey(ups => ups.UserId)
                .OnDelete(DeleteBehavior.Cascade);

            modelBuilder.Entity<UserPushSubscription>()
                .HasIndex(ups => ups.SubscriberId)
                .IsUnique();

            // PushNotificationThrottle relationships
            modelBuilder.Entity<PushNotificationThrottle>()
                .HasOne(t => t.RecipientUser)
                .WithMany()
                .HasForeignKey(t => t.RecipientUserId)
                .OnDelete(DeleteBehavior.Restrict);

            modelBuilder.Entity<PushNotificationThrottle>()
                .HasOne(t => t.SenderUser)
                .WithMany()
                .HasForeignKey(t => t.SenderUserId)
                .OnDelete(DeleteBehavior.Restrict);

            modelBuilder.Entity<PushNotificationThrottle>()
                .HasIndex(t => new { t.RecipientUserId, t.SenderUserId })
                .IsUnique();

            // Eager loading
            modelBuilder.Entity<User>()
                .Navigation(u => u.Contacts)
                .AutoInclude();

            modelBuilder.Entity<User>()
                .Navigation(u => u.ProfilePicture)
                .AutoInclude();

            modelBuilder.Entity<GroupUser>()
                .Navigation(gu => gu.User)
                .AutoInclude();

            modelBuilder.Entity<GroupUser>()
                .Navigation(gu => gu.Group)
                .AutoInclude();

            modelBuilder.Entity<Group>()
                .Navigation(g => g.CreatedByUser)
                .AutoInclude();

            modelBuilder.Entity<Group>()
                .Navigation(g => g.ProfilePicture)
                .AutoInclude();

            modelBuilder.Entity<Group>()
                .Navigation(g => g.GroupUsers)
                .AutoInclude();

            modelBuilder.Entity<Request>()
                .Navigation(r => r.UserFrom)
                .AutoInclude();

            modelBuilder.Entity<Request>()
                .Navigation(r => r.UserTo)
                .AutoInclude();

            modelBuilder.Entity<Recipient>()
                .Navigation(r => r.RecipientUser)
                .AutoInclude();

            modelBuilder.Entity<Recipient>()
                .Navigation(r => r.RecipientGroup)
                .AutoInclude();

            modelBuilder.Entity<Message>()
                .Navigation(m => m.Recipient)
                .AutoInclude();

            modelBuilder.Entity<Message>()
                .Navigation(m => m.Sender)
                .AutoInclude();

            modelBuilder.Entity<Message>()
                .Navigation(m => m.MediaContent)
                .AutoInclude();
        }
    }
}
