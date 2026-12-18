namespace ChatApp.Server.Services.Interfaces
{
    public interface IPushNotificationService
    {
        bool HasSubscription();
        void RegisterSubscription(string subscriberId);
        void RemoveSubscription(string subscriberId);
        void QueueNewMessageNotification(int recipientUserId, string senderName, string messagePreview, string? iconUrl);
    }
}
