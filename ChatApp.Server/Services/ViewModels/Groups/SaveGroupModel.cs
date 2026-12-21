namespace ChatApp.Server.Services.ViewModels.Groups
{
    public class SaveGroupModel
    {
        public int? Id { get; set; }
        public string Name { get; set; } = string.Empty;
        public string? Description { get; set; }
    }
}
