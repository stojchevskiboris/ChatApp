namespace ChatApp.Server.Services.Interfaces
{
    public interface IPushNotificationService
    {
        bool HasSubscription();
        void RegisterSubscription(string subscriberId);
        void RemoveSubscription(string subscriberId);
        void RemoveAllSubscriptions();
        void QueueNewMessageNotification(int senderUserId, int recipientUserId, string senderName, string messagePreview, string? iconUrl);
        void ResetThrottle(int recipientUserId, int senderUserId);
    }
}
