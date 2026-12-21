using System.ComponentModel;

namespace ChatApp.Server.Domain.Enums
{
    public enum GroupRoleEnum
    {
        [Description("Member")]
        Member = 0,

        [Description("Admin")]
        Admin = 1,

        [Description("Owner")]
        Owner = 2,
    }
}
