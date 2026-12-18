using System.Text.Json;
using ChatApp.Server.Configs.Authentication;
using ChatApp.Server.Configs.Authentication.Models;
using ChatApp.Server.Data.Interfaces;
using ChatApp.Server.Domain.Models;
using ChatApp.Server.Services.Interfaces;
using Microsoft.Extensions.Options;

namespace ChatApp.Server.Services.Implementations
{
    public class PushNotificationService : IPushNotificationService
    {
        private const string PushAlertSendUrl = "https://api.pushalert.co/rest/v1/send";
        private const int MaxTitleLength = 64;
        private const int MaxMessageLength = 192;
        private const int MaxDirectAlertsBeforeSummary = 5;
        private static readonly TimeSpan CooldownDuration = TimeSpan.FromDays(1);

        private readonly IHttpClientFactory _httpClientFactory;
        private readonly IUserPushSubscriptionRepository _pushSubscriptionRepository;
        private readonly IPushNotificationThrottleRepository _throttleRepository;
        private readonly AppSettings _appSettings;
        private readonly ILogger<PushNotificationService> _logger;

        public PushNotificationService(
            IHttpClientFactory httpClientFactory,
            IUserPushSubscriptionRepository pushSubscriptionRepository,
            IPushNotificationThrottleRepository throttleRepository,
            IOptions<AppSettings> appSettings,
            ILogger<PushNotificationService> logger)
        {
            _httpClientFactory = httpClientFactory;
            _pushSubscriptionRepository = pushSubscriptionRepository;
            _throttleRepository = throttleRepository;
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

        public void RemoveAllSubscriptions()
        {
            var currentUserId = Context.GetCurrentUserId();
            if (currentUserId <= 0)
            {
                return;
            }

            _pushSubscriptionRepository.RemoveAllByUserId(currentUserId);
        }

        public void ResetThrottle(int recipientUserId, int senderUserId)
        {
            if (recipientUserId <= 0 || senderUserId <= 0)
            {
                return;
            }

            try
            {
                _throttleRepository.ResetThrottle(recipientUserId, senderUserId);
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Error resetting push notification throttle for recipient {RecipientId} and sender {SenderId}.",
                    recipientUserId, senderUserId);
            }
        }

        public void QueueNewMessageNotification(int senderUserId, int recipientUserId, string senderName, string messagePreview, string? iconUrl)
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

            var now = DateTime.UtcNow;
            var throttle = _throttleRepository.GetByPair(recipientUserId, senderUserId);

            if (throttle != null && throttle.MutedUntilUtc.HasValue)
            {
                if (now < throttle.MutedUntilUtc.Value)
                {
                    _logger.LogInformation(
                        "Push notification throttled for recipient {RecipientId} from sender {SenderId} until {MutedUntilUtc:u}.",
                        recipientUserId,
                        senderUserId,
                        throttle.MutedUntilUtc.Value);
                    return;
                }

                // 1-day cooldown expired: reset cycle
                throttle.SentCount = 0;
                throttle.MutedUntilUtc = null;
            }

            var displaySender = string.IsNullOrWhiteSpace(senderName) ? "someone" : senderName.Trim();
            string titleToSend;
            string messageToSend;

            if (throttle == null)
            {
                throttle = new PushNotificationThrottle
                {
                    RecipientUserId = recipientUserId,
                    SenderUserId = senderUserId,
                    SentCount = 1,
                    MutedUntilUtc = null,
                    CreatedAt = now,
                    ModifiedAt = now
                };
                _throttleRepository.Create(throttle);

                titleToSend = displaySender;
                messageToSend = messagePreview;
            }
            else if (throttle.SentCount < MaxDirectAlertsBeforeSummary)
            {
                throttle.SentCount += 1;
                throttle.ModifiedAt = now;
                _throttleRepository.Update(throttle);

                titleToSend = displaySender;
                messageToSend = messagePreview;
            }
            else
            {
                // 6th alert: send summary and mute for 1 day (or until recipient reads messages)
                throttle.SentCount += 1;
                throttle.MutedUntilUtc = now.Add(CooldownDuration);
                throttle.ModifiedAt = now;
                _throttleRepository.Update(throttle);

                titleToSend = "New messages";
                messageToSend = $"You have new messages from {displaySender}";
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
                titleToSend,
                messageToSend,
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
