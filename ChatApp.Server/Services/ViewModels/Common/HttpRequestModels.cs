namespace ChatApp.Server.Services.ViewModels.Common
{
    public class HttpRequestIdModel
    {
        public int Id { get; set; }
        public bool IsGroup { get; set; }
    }

    public class HttpRequestQueryModel
    {
        public string Query { get; set; }
    }
}