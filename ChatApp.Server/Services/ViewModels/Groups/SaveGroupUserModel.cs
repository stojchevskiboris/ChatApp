namespace ChatApp.Server.Services.ViewModels.Groups
{
    public class SaveGroupUserModel
    {
        public int GroupId { get; set; }
        public int UserId { get; set; }
        public int Role { get; set; } = 0;
    }
}
