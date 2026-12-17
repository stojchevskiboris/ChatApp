namespace ChatApp.Server.Configs.Authentication.Models
{
    public class AppSettings
    {
        public string Secret { get; set; } = string.Empty;
        public string GiphyApiKey { get; set; } = string.Empty;
        public string PushAlertApiKey { get; set; } = string.Empty;
        public string ProdUrl { get; set; } = string.Empty;
    }
}
