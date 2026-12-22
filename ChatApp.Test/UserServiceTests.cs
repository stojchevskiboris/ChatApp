using ChatApp.Server.Common.Exceptions;
using ChatApp.Server.Common.Helpers;
using ChatApp.Server.Configs.Authentication.Models;
using ChatApp.Server.Data.Interfaces;
using ChatApp.Server.Domain.Models;
using ChatApp.Server.Services.Implementations;
using ChatApp.Server.Services.ViewModels.Users;
using Microsoft.AspNetCore.Http;
using Microsoft.Extensions.Options;
using Moq;

namespace ChatApp.Test
{
    public class UserServiceTests
    {
        [Fact]
        public void CreateUser_CreatedAtShouldNotBeOlderThanNow()
        {
            // Arrange
            var userRepositoryMock = new Mock<IUserRepository>();
            var requestRepositoryMock = new Mock<IRequestRepository>();
            var mediaRepositoryMock = new Mock<IMediaRepository>();
            var httpContextAccessorMock = new Mock<IHttpContextAccessor>();

            var appSettings = Options.Create(new AppSettings
            {
                Secret = "7bRntUF3TiG8Y3nBK0x1UJJuHUP"
            });

            var userService = new UserService(
                userRepositoryMock.Object,
                requestRepositoryMock.Object,
                mediaRepositoryMock.Object,
                appSettings,
                httpContextAccessorMock.Object);

            userRepositoryMock
                .Setup(r => r.GetAll())
                .Returns(new List<User>().AsQueryable());

            userRepositoryMock
                .Setup(r => r.Create(It.IsAny<User>()))
                .Returns((User u) => u);

            var before = DateTime.UtcNow;

            var encryptedPassword = PasswordHelper.EncryptForTest("P@SSWoRD");

            var model = new UserRegisterModel
            {
                Username = "testuser",
                Password = encryptedPassword,
                ConfirmPassword = encryptedPassword,
                DateOfBirth = "2000-01-01"
            };

            // Act
            var user = userService.CreateUser(model);

            // Assert
            userRepositoryMock.Verify(
                r => r.Create(It.Is<User>(u => u.CreatedAt >= before)),
                Times.Once);
        }

        [Fact]
        public void CreateUser_WhenUsernameAlreadyExists_ThrowsCustomException()
        {
            // Arrange
            var userRepositoryMock = new Mock<IUserRepository>();
            var requestRepositoryMock = new Mock<IRequestRepository>();
            var mediaRepositoryMock = new Mock<IMediaRepository>();
            var httpContextAccessorMock = new Mock<IHttpContextAccessor>();

            var appSettings = Options.Create(new AppSettings
            {
                Secret = "7bRntUF3TiG8Y3nBK0x1UJJuHUP"
            });

            var userService = new UserService(
                userRepositoryMock.Object,
                requestRepositoryMock.Object,
                mediaRepositoryMock.Object,
                appSettings,
                httpContextAccessorMock.Object);

            var existingUsers = new List<User>
            {
                new User { Username = "testuser" }
            };

            userRepositoryMock
                .Setup(r => r.GetAll())
                .Returns(() => existingUsers.AsQueryable());

            var encryptedPassword = PasswordHelper.EncryptForTest("P@SSWoRD");

            var model = new UserRegisterModel
            {
                Username = "testuser",
                Password = encryptedPassword,
                ConfirmPassword = encryptedPassword,
                DateOfBirth = "2000-01-01"
            };

            // Act & Assert
            var exception = Assert.Throws<CustomException>(() => userService.CreateUser(model));
            Assert.Equal("There is already registered user with the provided username", exception.Message);

            userRepositoryMock.Verify(r => r.Create(It.IsAny<User>()), Times.Never);
        }
    }
}