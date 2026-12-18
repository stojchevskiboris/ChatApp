using System.Text.Json;
using ChatApp.Server.Configs.Authentication;
using ChatApp.Server.Configs.Authentication.Models;
using ChatApp.Server.Data.Interfaces;
using ChatApp.Server.Services.Interfaces;
using Microsoft.Extensions.Options;

namespace ChatApp.Server.Services.Implementations
{
    public class PushNotificationService : IPushNotificationService
    {
        private const string PushAlertSendUrl = "https://api.pushalert.co/rest/v2/web-push/send";
        private const int MaxTitleLength = 64;
        private const int MaxMessageLength = 192;

        private readonly IHttpClientFactory _httpClientFactory;
        private readonly IUserPushSubscriptionRepository _pushSubscriptionRepository;
        private readonly AppSettings _appSettings;
        private readonly ILogger<PushNotificationService> _logger;

        public PushNotificationService(
            IHttpClientFactory httpClientFactory,
            IUserPushSubscriptionRepository pushSubscriptionRepository,
            IOptions<AppSettings> appSettings,
            ILogger<PushNotificationService> logger)
        {
            _httpClientFactory = httpClientFactory;
            _pushSubscriptionRepository = pushSubscriptionRepository;
            _appSettings = appSettings.Value;
            _logger = logger;
        }

        public bool HasSubscription()
        {
            var currentUserId = Context.GetCurrentUserId();
            if (currentUserId <= 0)
            {
                return false;
            }

            return _pushSubscriptionRepository.GetSubscriberIdsByUserId(currentUserId).Any();
        }

        public void RegisterSubscription(string subscriberId)
        {
            if (string.IsNullOrWhiteSpace(subscriberId))
            {
                return;
            }

            var currentUserId = Context.GetCurrentUserId();
            if (currentUserId <= 0)
            {
                return;
            }

            _pushSubscriptionRepository.UpsertSubscription(currentUserId, subscriberId);
        }

        public void RemoveSubscription(string subscriberId)
        {
            if (string.IsNullOrWhiteSpace(subscriberId))
            {
                return;
            }

            var currentUserId = Context.GetCurrentUserId();
            if (currentUserId <= 0)
            {
                return;
            }

            _pushSubscriptionRepository.RemoveSubscription(currentUserId, subscriberId);
        }

        public void QueueNewMessageNotification(int recipientUserId, string senderName, string messagePreview, string? iconUrl)
        {
            if (string.IsNullOrWhiteSpace(_appSettings.PushAlertApiKey) || string.IsNullOrWhiteSpace(_appSettings.ProdUrl))
            {
                _logger.LogWarning("PushAlertApiKey or ProdUrl is not configured. Skipping push notification.");
                return;
            }

            var subscriberIds = _pushSubscriptionRepository.GetSubscriberIdsByUserId(recipientUserId);
            if (subscriberIds.Count == 0)
            {
                return;
            }

            var httpClientFactory = _httpClientFactory;
            var apiKey = _appSettings.PushAlertApiKey;
            var prodUrl = _appSettings.ProdUrl;
            var logger = _logger;

            _ = Task.Run(() => SendViaPushAlertAsync(
                httpClientFactory,
                apiKey,
                prodUrl,
                logger,
                subscriberIds,
                senderName,
                messagePreview,
                iconUrl));
        }

        private static async Task SendViaPushAlertAsync(
            IHttpClientFactory httpClientFactory,
            string apiKey,
            string prodUrl,
            ILogger logger,
            List<string> subscriberIds,
            string senderName,
            string messagePreview,
            string? iconUrl)
        {
            try
            {
                var title = Truncate(string.IsNullOrWhiteSpace(senderName) ? "New message" : senderName.Trim(), MaxTitleLength);
                var message = Truncate(string.IsNullOrWhiteSpace(messagePreview) ? "You have a new message" : messagePreview.Trim(), MaxMessageLength);

                var formData = new List<KeyValuePair<string, string>>
                {
                    new("title", title),
                    new("message", message),
                    new("url", prodUrl)
                };

                if (!string.IsNullOrWhiteSpace(iconUrl) && iconUrl.StartsWith("https://", StringComparison.OrdinalIgnoreCase))
                {
                    formData.Add(new("icon", iconUrl));
                }

                if (subscriberIds.Count == 1)
                {
                    formData.Add(new("subscriber", subscriberIds[0]));
                }
                else
                {
                    formData.Add(new("subscribers", JsonSerializer.Serialize(subscriberIds)));
                }

                using var request = new HttpRequestMessage(HttpMethod.Post, PushAlertSendUrl)
                {
                    Content = new FormUrlEncodedContent(formData)
                };
                request.Headers.TryAddWithoutValidation("Authorization", $"api_key={apiKey.Trim()}");

                var httpClient = httpClientFactory.CreateClient("PushAlert");
                using var response = await httpClient.SendAsync(request);
                var responseBody = await response.Content.ReadAsStringAsync();

                if (!response.IsSuccessStatusCode)
                {
                    logger.LogWarning("PushAlert API returned HTTP {StatusCode}: {Body}", (int)response.StatusCode, responseBody);
                    return;
                }

                using var doc = JsonDocument.Parse(responseBody);
                if (doc.RootElement.TryGetProperty("success", out var successProp) && successProp.ValueKind == JsonValueKind.False)
                {
                    logger.LogWarning("PushAlert API failed to send notification: {Body}", responseBody);
                    return;
                }

                logger.LogInformation("PushAlert notification sent to {Count} subscriber(s) [{Subscribers}]: {Body}",
                    subscriberIds.Count,
                    string.Join(", ", subscriberIds),
                    responseBody);
            }
            catch (Exception ex)
            {
                logger.LogError(ex, "Error sending PushAlert notification.");
            }
        }

        private static string Truncate(string value, int maxLength)
        {
            if (value.Length <= maxLength)
            {
                return value;
            }

            return value.Substring(0, maxLength - 3) + "...";
        }
    }
}
