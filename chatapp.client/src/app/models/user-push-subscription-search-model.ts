import { BaseSearchModel } from "./base-search-model";

export interface UserPushSubscriptionSearchModel extends BaseSearchModel {
  userId?: number;
  username?: string;
  subscriberId?: string;
}
