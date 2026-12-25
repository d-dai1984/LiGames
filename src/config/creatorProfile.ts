/**
 * 创作者个人信息与社交媒体配置。
 * 修改此处即可更新大厅「关于我」弹窗中的昵称、简介、头像或社交媒体平台。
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
  accountMeta: string;
  roleBadge: string;
  avatarUrl: string;
  bioLines: readonly string[];
  bio: string;
  socials: readonly CreatorSocialLink[];
}

const BIO_LINES = [
  '家庭摄影 / 汽车摄影 / 风光摄影 / 手机摄影',
  '熟练使用PS但不会画画的设计师',
  '喜欢各种数码设备和奇奇怪怪东西的大龄男青年',
  '有两个娃，一男一女，有两部车，都是绿牌',
  '理想汽车野生摄影师',
] as const;

export const CREATOR_PROFILE: CreatorProfile = {
  displayName: '呆呆阿呆',
  accountMeta: '小红书号：d_dai1984 · IP属地：广东',
  roleBadge: '汽车博主 · 摄影师',
  avatarUrl: './covers/creator-avatar.jpg',
  bioLines: BIO_LINES,
  bio: BIO_LINES.join('\n'),
  socials: [
    {
      id: 'xiaohongshu',
      platform: '小红书',
      badgeText: '小红书',
      description: '家庭 / 汽车 / 风光摄影与车载小游戏日常',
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
