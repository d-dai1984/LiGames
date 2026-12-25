/**
 * 创作者个人信息与社交媒体配置。
 * 修改此处即可更新大厅「关于我」弹窗中的称呼、简介或新增更多社交媒体平台。
 */

export type CreatorSocialPlatformId = 'xiaohongshu' | 'weibo' | (string & {});

export interface CreatorSocialLink {
  id: CreatorSocialPlatformId;
  platform: string;
  badgeText: string;
  description: string;
  url: string;
  accentColor: string;
}

export interface CreatorProfile {
  displayName: string;
  roleBadge: string;
  bio: string;
  socials: readonly CreatorSocialLink[];
}

export const CREATOR_PROFILE: CreatorProfile = {
  displayName: '小游戏创作者',
  roleBadge: '独立制作 · 持续更新中',
  bio: '喜欢折腾轻松解压的互动小游戏，希望给旅途小憩与家人朋友聚会带来更多欢笑。欢迎在小红书和微博关注我，第一时间获取新游戏上线动态，也欢迎私信分享你的好玩点子。',
  socials: [
    {
      id: 'xiaohongshu',
      platform: '小红书',
      badgeText: '小红书',
      description: '查看小游戏开发日常、试玩视频与更新预告',
      url: 'https://www.xiaohongshu.com/user/profile/55b036655894462e7a5802e1?xsec_token=ABwU9pf6fhmQ3R5qFEuF6pAZStasN9gWiN4YBFk0mn1QE=&xsec_source=pc_user',
      accentColor: '#FF2442',
    },
    {
      id: 'weibo',
      platform: '微博',
      badgeText: '微博',
      description: '关注日常动态分享与互动交流',
      url: 'https://weibo.com/u/1598402474',
      accentColor: '#FF8200',
    },
  ],
} as const;

export function getCreatorSocialLinks(): readonly CreatorSocialLink[] {
  return CREATOR_PROFILE.socials;
}
