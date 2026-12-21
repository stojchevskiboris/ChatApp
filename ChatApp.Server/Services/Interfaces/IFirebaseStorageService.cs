
namespace ChatApp.Server.Services.Interfaces
{
    public interface IFirebaseStorageService
    {
        public void GetAllPhotoUris();
        public Task<List<Uri>> ListAllFilesAsync();
        public Task<string> UploadAvatarFileAsync(IFormFile file);
        public Task<string> UploadGroupAvatarFileAsync(IFormFile file, int groupId);
        public Task<string> UploadMediaFileAsync(IFormFile file);
        public Task<(string Url, int FileSize)> UploadGifFileAsync(string gifUrl);
    }
}
